import threading
import time

import uvicorn


def run_server():
    # For one's own computer only. A server runs the app through Docker, see docs/HOSTING.md.
    uvicorn.run("app.main:app", host="127.0.0.1", port=8000, log_level="error")


if __name__ == "__main__":
    print("Running...")

    server_thread = threading.Thread(target=run_server, daemon=True)
    server_thread.start()

    time.sleep(1.5)

    try:
        print("Server works. To stop use Ctrl+C.")
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print("\nStopping...")
