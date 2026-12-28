import { setTimeout as delay } from "node:timers/promises";

export function createCdpSession(report, fixture) {
  const clients = [];
  class CDP {
    constructor(socket) {
      this.socket = socket;
      this.seq = 0;
      this.pending = new Map();
      socket.addEventListener("message", (event) => {
        const msg = JSON.parse(event.data);
        const p = this.pending.get(msg.id);
        if (p) {
          clearTimeout(p.timer);
          this.pending.delete(msg.id);
          if (msg.error)
            p.reject(new Error(`${p.method}: ${msg.error.message}`));
          else p.resolve(msg.result);
        } else if (
          [
            "Runtime.exceptionThrown",
            "Runtime.consoleAPICalled",
            "Log.entryAdded",
          ].includes(msg.method)
        )
          report.console.push(msg);
      });
      socket.addEventListener("close", () => {
        for (const p of this.pending.values()) {
          clearTimeout(p.timer);
          p.reject(new Error("CDP closed"));
        }
        this.pending.clear();
      });
    }
    static async connect(url) {
      const socket = new WebSocket(url);
      await new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error("WebSocket deadline")),
          7000,
        );
        socket.addEventListener(
          "open",
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
        socket.addEventListener(
          "error",
          () => {
            clearTimeout(timer);
            reject(new Error("WebSocket failed"));
          },
          { once: true },
        );
      });
      const client = new CDP(socket);
      clients.push(client);
      return client;
    }
    call(method, params = {}) {
      const id = ++this.seq;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          this.pending.delete(id);
          reject(new Error(`${method} deadline`));
        }, 8500);
        this.pending.set(id, { resolve, reject, timer, method });
        this.socket.send(JSON.stringify({ id, method, params }));
      });
    }
    async eval(expression) {
      const r = await this.call("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true,
      });
      if (r.exceptionDetails)
        throw new Error(
          r.exceptionDetails.exception?.description || r.exceptionDetails.text,
        );
      return r.result.value;
    }
    wait(expression, timeout = 6500) {
      return this.eval(
        `new Promise((resolve, reject) => { const end = Date.now() + ${timeout}; const check = () => { try { const value = Boolean(${expression}); if (value) return resolve(value); if (Date.now() >= end) return reject(new Error("DOM deadline: " + ${JSON.stringify(expression)})); setTimeout(check, 40); } catch (error) { reject(error); } }; check(); })`,
      );
    }
  }
  async function poll(probe, timeout = 6500) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const value = await probe();
      if (value) return value;
      if (fixture.childClosed)
        throw new Error(`Electron exited: ${fixture.stderr}`);
      await delay(80);
    }
    throw new Error("Host deadline");
  }

  return { CDP, clients, poll };
}
