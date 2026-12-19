import "server-only";

import net from "node:net";
import tls from "node:tls";

interface SendMagicLinkOptions {
  to: string;
  url: string;
}

function encodeBase64(value: string): string {
  return Buffer.from(value, "utf8").toString("base64");
}

function readSmtpResponse(socket: net.Socket | tls.TLSSocket): Promise<string> {
  return new Promise((resolve, reject) => {
    let buffer = "";
    const onData = (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split(/\r?\n/);
      // SMTP multiline responses have '-' after the 3-digit code; final line has ' '
      for (let i = 0; i < lines.length - 1; i++) {
        if (/^\d{3} /.test(lines[i])) {
          cleanup();
          resolve(buffer);
          return;
        }
      }
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const onClose = () => {
      cleanup();
      reject(new Error("SMTP connection closed unexpectedly"));
    };
    const cleanup = () => {
      socket.off("data", onData);
      socket.off("error", onError);
      socket.off("close", onClose);
    };
    socket.on("data", onData);
    socket.on("error", onError);
    socket.on("close", onClose);
  });
}

async function sendSmtpCommand(
  socket: net.Socket | tls.TLSSocket,
  command: string,
  expectedPrefix: string
): Promise<string> {
  socket.write(`${command}\r\n`);
  const response = await readSmtpResponse(socket);
  if (!response.startsWith(expectedPrefix)) {
    throw new Error(`SMTP error for "${command.split(" ")[0]}": ${response.trim()}`);
  }
  return response;
}

export async function sendMagicLinkEmail({
  to,
  url,
}: SendMagicLinkOptions): Promise<void> {
  const host = process.env.EMAIL_SERVER_HOST;
  const port = Number(process.env.EMAIL_SERVER_PORT || "587");
  const user = process.env.EMAIL_SERVER_USER;
  const pass = process.env.EMAIL_SERVER_PASSWORD;
  const from = process.env.EMAIL_FROM || "TabSmack <noreply@help.tabsmack.com>";

  if (!host) {
    if (process.env.NODE_ENV === "development") {
      console.info(`[TabSmack Auth] Magic link for ${to}: ${url}`);
      return;
    }
    throw new Error("EMAIL_SERVER_HOST is not configured");
  }

  const useImplicitTls = port === 465;

  let socket: net.Socket | tls.TLSSocket = await new Promise((resolve, reject) => {
    const conn = useImplicitTls
      ? tls.connect({ host, port, servername: host }, () => resolve(conn))
      : net.connect({ host, port }, () => resolve(conn));
    conn.setTimeout(15000, () => {
      conn.destroy(new Error("SMTP connection timed out"));
    });
    conn.once("error", reject);
  });

  try {
    const greeting = await readSmtpResponse(socket);
    if (!greeting.startsWith("220")) {
      throw new Error(`Unexpected SMTP greeting: ${greeting.trim()}`);
    }

    const ehloResp = await sendSmtpCommand(socket, "EHLO tabsmack.local", "250");

    if (!useImplicitTls && ehloResp.includes("STARTTLS")) {
      await sendSmtpCommand(socket, "STARTTLS", "220");
      socket = await new Promise<tls.TLSSocket>((resolve, reject) => {
        const tlsSocket = tls.connect(
          { socket, servername: host },
          () => resolve(tlsSocket)
        );
        tlsSocket.once("error", reject);
      });
      await sendSmtpCommand(socket, "EHLO tabsmack.local", "250");
    }

    if (user && pass) {
      const authPlain = Buffer.from(`\0${user}\0${pass}`, "utf8").toString("base64");
      try {
        await sendSmtpCommand(socket, `AUTH PLAIN ${authPlain}`, "235");
      } catch {
        await sendSmtpCommand(socket, "AUTH LOGIN", "334");
        await sendSmtpCommand(socket, encodeBase64(user), "334");
        await sendSmtpCommand(socket, encodeBase64(pass), "235");
      }
    }

    const fromAddress = from.match(/<([^>]+)>/)?.[1] ?? from;
    await sendSmtpCommand(socket, `MAIL FROM:<${fromAddress}>`, "250");
    await sendSmtpCommand(socket, `RCPT TO:<${to}>`, "250");
    await sendSmtpCommand(socket, "DATA", "354");

    const subject = "Sign in to TabSmack";
    const textBody = `Click the link below to sign in to TabSmack:\n\n${url}\n\nThis link expires in 24 hours. If you didn't request it, you can safely ignore this email.`;
    const htmlBody = `
      <div style="font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif; background:#F7F6F2; padding:32px 16px; color:#141416;">
        <div style="max-width:440px; margin:0 auto; background:#FFFFFF; border-radius:16px; padding:28px; border:1px solid rgba(0,0,0,0.08);">
          <p style="font-size:13px; font-weight:700; letter-spacing:0.12em; text-transform:uppercase; color:#6B6860; margin:0 0 8px;">TABSMACK</p>
          <h1 style="font-size:20px; font-weight:800; margin:0 0 12px;">One-click sign in</h1>
          <p style="font-size:14px; line-height:1.5; color:#4A4842; margin:0 0 24px;">Click the button below to sign in to your TabSmack account. This link expires in 24 hours.</p>
          <a href="${url}" style="display:inline-block; background:#FF4D2E; color:#FFFFFF; font-weight:700; font-size:14px; text-decoration:none; padding:12px 22px; border-radius:9999px;">Sign in to TabSmack</a>
          <p style="font-size:13px; color:#6B6860; margin:24px 0 0;">If you didn't request this email, you can safely ignore it.</p>
        </div>
      </div>
    `.trim();

    const message = [
      `From: ${from}`,
      `To: <${to}>`,
      `Subject: ${subject}`,
      `MIME-Version: 1.0`,
      `Content-Type: multipart/alternative; boundary="tabsmack-boundary"`,
      ``,
      `--tabsmack-boundary`,
      `Content-Type: text/plain; charset=utf-8`,
      ``,
      textBody,
      ``,
      `--tabsmack-boundary`,
      `Content-Type: text/html; charset=utf-8`,
      ``,
      htmlBody,
      ``,
      `--tabsmack-boundary--`,
      `.`,
    ].join("\r\n");

    await sendSmtpCommand(socket, message, "250");
    await sendSmtpCommand(socket, "QUIT", "221").catch(() => undefined);
  } finally {
    socket.destroy();
  }
}
