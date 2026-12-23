import os, sys, json, uuid, hmac, hashlib, getpass
from pathlib import Path
sys.path.insert(0, '/opt/lz12-muse')
from musegadget import config, identity
from musegadget.service import Service, run_service
from musegadget.pair import pair, PairOutcome

class NoCommands:
    def specs(self, **kwargs):
        return {}
    def run(self, *args):
        return {'ok':False, 'error':{'code':'forbidden','message':'Messaging only'}}

class ChatOnly(Service):
    async def _handle_local(self, reader, writer):
        # A stopped LZ12 job closes its socket. Cancel the local wait and
        # subscription without disconnecting other rooms or unpairing.
        import asyncio
        pending=set()
        try:
            line=await asyncio.wait_for(reader.readline(),10)
            req=json.loads(line)
            if req.get('op')=='muse_name':
                result=self._local_muse_name()
            elif req.get('op')=='subscribe_chat':
                return await self._local_subscribe(req,reader,writer)
            else:
                reply=asyncio.create_task(self._local_request(line))
                closed=asyncio.create_task(reader.read(1))
                pending={reply,closed}
                ready,_=await asyncio.wait(pending,return_when=asyncio.FIRST_COMPLETED)
                if closed in ready:
                    return
                result=reply.result()
            writer.write(json.dumps(result).encode()+b"\n")
            await writer.drain()
        except Exception:
            if not writer.is_closing():
                writer.write(b'{"ok":false,"error":"Muse request failed"}\n')
        finally:
            for task in pending:
                task.cancel()
            writer.close()
            if pending:
                await asyncio.gather(*pending,return_exceptions=True)

    async def _local_subscribe(self, request, reader, writer):
        writer.write(b'{"type":"error","error":"subscription disabled"}\n')
        await writer.drain()
    async def _local_request(self,line):
        r=json.loads(line)
        try:
            key=uuid.UUID(r.get('session_id',''))
        except (ValueError,TypeError,AttributeError):
            return {'ok':False,'error':'Missing conversation'}
        # Never address the main Muse chat or let callers pick external chat IDs.
        digest=hmac.new(self.secret,key.bytes,hashlib.sha256).digest()
        r['session_id']=str(uuid.UUID(bytes=digest[:16],version=4))
        from pictures import collect
        from musegadget.muse_turn import _acknowledged_message_ids
        session = self._routable()
        if r.get('op') == 'room_history':
            if not session:
                return {'ok':False}
            resp = await session.request('GET','/chat/history?limit=48&session_id='+r['session_id'])
            events = []
            for e in resp['response']['result']['chat_events']:
                p = e.get('payload') or {}
                if p.get('session_id') != r['session_id'] or p.get('hidden') or e.get('hidden'):
                    continue
                name=e.get('event_name')
                if name not in ('message.user','message.assistant'):
                    continue
                if p.get('visibility') != 'public' or (name=='message.assistant' and p.get('status')!='completed'):
                    continue
                meta=p.get('metadata') or {}
                root=str(meta.get('root_message_execution_id') or '')
                turn=hmac.new(self.secret,root.encode(),hashlib.sha256).hexdigest()[:24] if root else None
                body=p.get('display_text') or e.get('display_text') or p.get('content')
                if isinstance(body,str) and body.strip():
                    events.append(dict(role=name.split('.')[1],seq=e.get('seq'),time=e.get('occurred_at_ms') or p.get('occurred_at_ms'),phone=bool(meta.get('client_app_id')),turn=turn,text=body[:6000]))
            return {'ok':True,'events':events}
        result = await super()._local_request(json.dumps(r).encode())
        if session and session is self._routable() and result.get('ok') and r.get('wait'):
            try:
                ids = _acknowledged_message_ids(result['response'])
                await collect(session, r['session_id'], ids, result)
            except Exception:
                result['media_unavailable'] = True
        return result
    def _local_muse_name(self):
        return {'ok':self._routable() is not None,'paired':bool(config.load_json(config.PAIRING_FILE))}

def build(**kw):
    s=ChatOnly(**kw,display_name='LZ12',model_id='lz12-chat',model_name='LZ12 Chat',guide=None)
    f=config.state_dir()/'chat-key'
    if not f.exists():
        with f.open('xb') as fp:
            fp.write(os.urandom(32))
    s.secret=f.read_bytes()
    if len(s.secret)!=32: raise RuntimeError('Invalid chat key')
    return s

if __name__=='__main__':
    os.umask(0o077)
    if sys.argv[1:] == ['pair']:
        if config.load_json(config.PAIRING_FILE): sys.exit('Already paired.')
        token=getpass.getpass('Muse SDK Token (hidden): ').strip()
        if not token: sys.exit('Cancelled.')
        os.environ[config.SDK_TOKEN_ENV]=token
        try: config.sdk_token()
        except ValueError: sys.exit('Invalid token format.')
        f=config.state_dir()/config.SDK_TOKEN_FILE
        f.write_text(token)
        result=pair(on_open=lambda w:print('Muse App → Settings → Devices → Add Device → '+w.ble_name+' (10 min)',flush=True))
        if result.outcome!=PairOutcome.PAIRED:
            sys.exit('Pairing failed: '+result.outcome.value)
        print('Paired.')
    else:
        run_service(identity.load_or_create(),NoCommands(),config.sdk_token(),make_service=build)
