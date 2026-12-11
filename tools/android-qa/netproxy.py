#!/usr/bin/env python3
"""Controllable TCP proxy between the emulator's app (10.0.2.2:LISTEN) and the Firestore emulator (127.0.0.1:UPSTREAM).

It lets the e2e scenarios put the *network* in a known state without touching the app or the emulator's own settings:
  forward    normal
  stall_ack  the app's requests reach the server, but the server's answers are held back (delayed acknowledgement)
  down       connections are reset and refused (offline)
The mode is the content of a file, so the test runner (another process on the same runner) can switch it at any time.
Runs on the CI runner only; carries synthetic data to a throw-away local database.
"""
import asyncio, os, sys

LISTEN = int(os.environ.get("QA_PROXY_LISTEN", "8080"))
UPSTREAM = int(os.environ.get("QA_PROXY_UPSTREAM", "8081"))
MODE_FILE = os.environ.get("QA_PROXY_MODE_FILE", "/tmp/qa-proxy-mode")
live = set()


def mode():
    try:
        return open(MODE_FILE).read().strip() or "forward"
    except OSError:
        return "forward"


async def pump(reader, writer, held_when):
    try:
        while True:
            data = await reader.read(65536)
            if not data:
                break
            while mode() == held_when:        # hold the bytes (not drop them) until the mode changes
                await asyncio.sleep(0.05)
            if mode() == "down":
                break
            writer.write(data)
            await writer.drain()
    except (ConnectionError, asyncio.CancelledError):
        pass
    finally:
        try:
            writer.close()
        except Exception:
            pass


async def handle(creader, cwriter):
    if mode() == "down":
        cwriter.close(); return
    try:
        sreader, swriter = await asyncio.open_connection("127.0.0.1", UPSTREAM)
    except OSError:
        cwriter.close(); return
    pair = (cwriter, swriter)
    live.add(pair)
    await asyncio.gather(pump(creader, swriter, None), pump(sreader, cwriter, "stall_ack"), return_exceptions=True)
    live.discard(pair)


async def watchdog():
    """When the network goes down, reset every open connection at once."""
    while True:
        if mode() == "down":
            for c, s in list(live):
                for w in (c, s):
                    try:
                        w.transport.abort()
                    except Exception:
                        pass
        await asyncio.sleep(0.1)


async def main():
    open(MODE_FILE, "w").write("forward")
    server = await asyncio.start_server(handle, "0.0.0.0", LISTEN)
    print(f"qa netproxy: 0.0.0.0:{LISTEN} -> 127.0.0.1:{UPSTREAM}, mode file {MODE_FILE}", flush=True)
    asyncio.create_task(watchdog())
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        sys.exit(0)
