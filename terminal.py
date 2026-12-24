import os, sys, pty, select, signal, fcntl, termios, struct, json, base64
pid,fd=pty.fork()
if not pid:
    os.environ.update(TERM="xterm-256color",COLORTERM="truecolor")
    if sys.argv[1:2]==["container"]:
        os.execvp("docker",["docker",*sys.argv[3:],"exec","-it",sys.argv[2],"sh"])
    if sys.argv[1:2]==["openssh"]:
        os.execv("/usr/bin/ssh",["ssh","-tt","-F","/dev/null","-a","-x",
            "-o","StrictHostKeyChecking=yes","-o","HostKeyAlgorithms=ssh-ed25519",
            "-o","UserKnownHostsFile="+sys.argv[2],"-o","ServerAliveInterval=25",
            "-o","ConnectTimeout=8","127.0.0.1"])
    if sys.argv[1:2]==["host"]:
        os.environ.update(SHELL="/bin/bash")
        os.execv("/bin/bash",["-bash","-i"])
    os.execvp("bash",["bash","-i"])
try:
    while True:
        ready=select.select([fd,0],[],[])[0]
        if fd in ready:
            b=os.read(fd,65536)
            if not b: break
            sys.stdout.buffer.write(b)
            sys.stdout.flush()
        if 0 in ready:
            b=os.read(0,65536)
            if not b: break
            buf=locals().get("buf",b"")+b
            while b"\n" in buf:
                line,buf=buf.split(b"\n",1)
                x=json.loads(line)
                if 'cols' in x: fcntl.ioctl(fd,termios.TIOCSWINSZ,struct.pack("HHHH",x['rows'],x['cols'],0,0))
                else:
                    data=memoryview(x['data'].encode())
                    while data:
                        data=data[os.write(fd,data):]
except OSError: pass
finally:
    os.close(fd)
    try: os.kill(pid,signal.SIGHUP)
    except OSError: pass
