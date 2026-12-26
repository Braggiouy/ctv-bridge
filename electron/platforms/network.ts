/** Local network helpers, free of Electron imports so they can be tested. */
import net from "node:net";
import os from "node:os";

/** This computer's external IPv4 addresses. */
export function localIpv4Addresses(): string[] {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((info) => info?.family === "IPv4" && !info.internal)
    .map((info) => info!.address);
}

/** Whether something accepts TCP connections on the port, within `timeoutMs`. */
export function probePort(
  host: string,
  port: number,
  timeoutMs: number
): Promise<"open" | "refused" | "unreachable"> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port, timeout: timeoutMs });
    const done = (result: "open" | "refused" | "unreachable") => {
      socket.destroy();
      resolve(result);
    };
    socket.once("connect", () => done("open"));
    socket.once("timeout", () => done("unreachable"));
    socket.once("error", (error: NodeJS.ErrnoException) =>
      done(error.code === "ECONNREFUSED" ? "refused" : "unreachable")
    );
  });
}
