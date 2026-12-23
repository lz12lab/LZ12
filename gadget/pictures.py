"""Resolve only Muse image presentations in this side chat's current turn."""
import asyncio
import base64
from urllib.parse import quote

LIMIT = 6 * 1024 * 1024

def presentations(rows, sid, ids):
    accept = False
    found = {}
    for row in rows:
        p = row.get('payload') or {}
        if p.get('session_id') != sid:
            continue
        if row.get('event_name') == 'message.user':
            accept = any(key in ids for key in (p.get('message_id'), row.get('message_id'), p.get('id')))
        if not accept or row.get('role') != 'assistant' or p.get('kind') != 'image':
            continue
        if row.get('event_name') != 'delta.presentation':
            continue
        for image in (p.get('data') or {}).get('images') or []:
            path = image.get('path','').removeprefix('sandbox://')
            if not path.startswith('workspace/') or any(part in ('','.','..') for part in path.split('/')):
                continue
            if len(path)>1024 or '\\' in path or '%' in path or any(ord(c)<32 for c in path):
                continue
            if image.get('mime') in ('image/png','image/jpeg','image/gif','image/webp'):
                found[path] = image.get('byte_len')
    return found

async def read_image(session, path, size):
    if type(size) is not int or not 0 < size <= LIMIT:
        raise ValueError('size')
    async with session.stream_http('GET','/fs/raw/'+quote(path,safe='/')) as stream:
        if stream.status != 200:
            raise ValueError('status '+str(stream.status))
        data = bytearray()
        async for chunk in stream:
            data.extend(chunk)
            if len(data)>size:
                raise ValueError('length')
        if len(data)!=size:
            raise ValueError('incomplete')
        return base64.b64encode(data).decode('ascii')

async def collect(session, sid, ids, reply):
    async with asyncio.timeout(12):
        response = await session.request('GET','/chat/history?limit=24&session_id='+sid)
        rows = response['response']['result']['chat_events']
        images = presentations(rows,sid,ids)
        remaining = LIMIT
        for path,size in images.items():
            try:
                if size>remaining:
                    raise ValueError('limit')
                data = await read_image(session,path,size)
                remaining -= size
                reply.setdefault('pictures',[]).append(data)
            except Exception:
                reply['picture_error'] = True
