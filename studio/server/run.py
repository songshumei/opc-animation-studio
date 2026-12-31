"""Start the studio: python -m server.run (tools/studio.py start does it).

Always: http on STUDIO_HOST:STUDIO_PORT, as before. With STUDIO_PUBLIC_PORT set, https on every address of this machine
as well, for people on the internet (login is then always required, see config.NO_LOGIN). One process, one app: jobs,
sessions and live events are shared. The certificate is STUDIO_PUBLIC_CERT / STUDIO_PUBLIC_KEY, or one made here for
the address STUDIO_PUBLIC_HOST (self-signed: the browser asks once whether to go on; the connection is encrypted).
"""
import asyncio
import contextlib
import ipaddress
import os
import shutil
import subprocess
import sys

import uvicorn

from .config import HOST, PORT, PUBLIC_PORT, VAR, env


def certificate() -> tuple[str, str]:
    c, k = env("STUDIO_PUBLIC_CERT", ""), env("STUDIO_PUBLIC_KEY", "")
    if c and k:
        return c, k
    host = env("STUDIO_PUBLIC_HOST", "") or "localhost"
    d = VAR / "tls"
    cert, key, made = d / "cert.pem", d / "key.pem", d / "host.txt"
    if not (cert.exists() and key.exists() and made.exists() and made.read_text(encoding="utf-8") == host):
        exe = shutil.which("openssl")
        if not exe:
            sys.exit("公网入口要一张证书：装 openssl，或者在 local.env 里写 STUDIO_PUBLIC_CERT 和 STUDIO_PUBLIC_KEY")
        try:
            ipaddress.ip_address(host)
            alt = f"IP:{host}"
        except ValueError:
            alt = f"DNS:{host}"
        d.mkdir(parents=True, exist_ok=True)
        os.chmod(d, 0o700)
        subprocess.run([exe, "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "3650",
                        "-subj", "/CN=Animation Studio", "-addext", f"subjectAltName={alt}", "-keyout", str(key), "-out", str(cert)],
                       check=True, capture_output=True)
        os.chmod(key, 0o600)
        made.write_text(host, encoding="utf-8")
    return str(cert), str(key)


class Second(uvicorn.Server):
    """The first server gets the stop signal and stops this one."""
    @contextlib.contextmanager
    def capture_signals(self):
        yield


async def main():
    first = uvicorn.Server(uvicorn.Config("server.app:app", host=HOST, port=PORT, proxy_headers=True))
    if not PUBLIC_PORT:
        return await first.serve()
    cert, key = certificate()
    # (nobody in front of it: X-Forwarded-For from outside is not believed; startup and shutdown of the app belong to the first)
    second = Second(uvicorn.Config("server.app:app", host="0.0.0.0", port=PUBLIC_PORT, proxy_headers=False, server_header=False,
                                   ssl_certfile=cert, ssl_keyfile=key, lifespan="off"))
    task = asyncio.create_task(serve_second(first, second))
    try:
        await first.serve()
    finally:
        second.should_exit = True
        await task


async def serve_second(first, second):
    while not first.started:
        if first.should_exit:
            return
        await asyncio.sleep(0.1)
    try:
        await second.serve()
    except SystemExit:   # the port is taken: the studio itself goes on
        print(f"✘ 公网入口没有开起来：端口 {PUBLIC_PORT} 用不了", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
