"""One native Chrome window on a private, authenticated X display. No DevTools."""
import base64, io, json, os, signal, subprocess as sp, sys, time
from PIL import ImageGrab

def run(*command):
    return sp.run(command, stdout=sp.PIPE, stderr=sp.DEVNULL, check=True,timeout=4).stdout

def key(value):
    names={'Control+a':'ctrl+a','Backspace':'BackSpace','Enter':'Return','ArrowDown':'Down','ArrowRight':'Right','ArrowLeft':'Left','ArrowUp':'Up','PageDown':'Next','PageUp':'Prior','Tab':'Tab','Home':'Home','End':'End','Escape':'Escape','Delete':'Delete'}
    name=names.get(value.removeprefix('Shift+'))
    if name:
        run('xdotool','key','--clearmodifiers',('shift+' if value.startswith('Shift+') else '')+name)

clip=None
def paste(text):
    global clip
    if not text or len(text)>100000:return
    if clip and clip.poll() is None: clip.terminate()
    # Input is never put into the process arguments or logged.
    clip=sp.Popen(['xclip','-selection','clipboard','-quiet'],stdin=sp.PIPE,stdout=sp.DEVNULL,stderr=sp.DEVNULL)
    clip.stdin.write(text.encode())
    clip.stdin.close()
    time.sleep(.025)
    run('xdotool','key','--clearmodifiers','ctrl+v')
    time.sleep(.045)

size=None
def resize(w,h):
    global size
    w,h=max(500,min(2560,int(w))),max(360,min(1920,int(h)))
    if size==(w,h):return
    name=f'lz{w}x{h}'
    if (w,h)==(2560,1920):name='2560x1920'
    else:
        run('xrandr','--newmode',name,'60',*[str(i) for i in (w,w+8,w+16,w+32,h,h+4,h+8,h+16)])
        run('xrandr','--addmode','screen',name)
    run('xrandr','--output','screen','--mode',name)
    if size and size!=(2560,1920):
        old='lz%dx%d'%size
        run('xrandr','--delmode','screen',old)
        run('xrandr','--rmmode',old)
    size=w,h

def act(a):
    kind=a['type']
    if kind=='resize':resize(a['width'],a['height'])
    elif kind=='frame':
        buf=io.BytesIO()
        ImageGrab.grab(xdisplay=os.environ['DISPLAY']).save(buf,'JPEG',quality=83)
        return base64.b64encode(buf.getvalue()).decode('ascii')
    elif kind in ('move','down','up','wheel','click'):
        x,y=[str(max(0,min(int(a[k]),n-1))) for k,n in zip(('x','y'),size)]
        cmd=['xdotool','mousemove',x,y]
        if kind=='wheel':
            dy=a.get('dy',0)
            if not dy:return
            cmd+=['click','--repeat',str(min(7,max(1,round(abs(dy)/80)))),'--delay','8','5' if dy>0 else '4']
        elif kind!='move':cmd+=[{'down':'mousedown','up':'mouseup','click':'click'}[kind],'1']
        run(*cmd)
    elif kind=='text':paste(a['text'])
    elif kind=='key':key(a['key'])
    elif kind=='goto' and a['url'].startswith(('https://','http://')):
        run('xdotool','key','ctrl+l')
        paste(a['url'])
        run('xdotool','key','Return')

def stop(*_):raise SystemExit
signal.signal(signal.SIGTERM,stop)
resize(1100,800)
wm=sp.Popen(['openbox','--config-file',sys.argv[2]],stdout=sp.DEVNULL)
browser=None
try:
    time.sleep(.25)
    browser=sp.Popen(['/usr/bin/google-chrome-stable','--user-data-dir='+sys.argv[1],'--no-first-run','--no-default-browser-check','--restore-last-session','--start-maximized','--disable-dev-shm-usage'],stdin=sp.DEVNULL,stdout=sp.DEVNULL,stderr=sp.DEVNULL)
    for _ in range(80):
        if browser.poll() is not None:raise SystemExit(1)
        window=sp.run(['xdotool','search','--onlyvisible','--class','google-chrome'],stdout=sp.DEVNULL,stderr=sp.DEVNULL)
        if window.returncode==0:break
        time.sleep(.1)
    else:raise SystemExit(1)
    for line in sys.stdin:
        if browser.poll() is not None:break
        try:print(json.dumps({'result':act(json.loads(line))}),flush=True)
        except Exception as e:print(json.dumps({'error':type(e).__name__}),flush=True)
finally:
    if browser and browser.poll() is None:
        browser.terminate()
        try:browser.wait(8)
        except sp.TimeoutExpired:browser.kill()
    if clip and clip.poll() is None:clip.terminate()
    wm.terminate()
