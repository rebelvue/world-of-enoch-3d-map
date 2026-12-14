import sys, json, asyncio
from playwright.async_api import async_playwright
async def main():
    views = json.loads(sys.argv[1])
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        pg = await b.new_page(viewport={"width": int(sys.argv[2]) if len(sys.argv) > 2 else 1280, "height": int(sys.argv[3]) if len(sys.argv) > 3 else 720})
        logs = []
        pg.on("console", lambda m: logs.append(m.text))
        pg.on("pageerror", lambda e: logs.append("ERR " + str(e)))
        for name, q in views:
            await pg.goto("http://127.0.0.1:8765/test/index.html?" + q)
            try:
                await pg.wait_for_function("window.__done", timeout=600000, polling=1000)
            except Exception as e:
                logs.append("timeout " + name)
            info = await pg.evaluate("window.__done")
            await pg.screenshot(path=f"/workspace/work/enoch/bld/render/{name}.png")
            print(name, info)
        print("\n".join(logs[-30:]))
        await b.close()
asyncio.run(main())
