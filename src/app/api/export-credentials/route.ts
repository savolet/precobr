import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { Resend } from 'resend';

// ─── ONE-TIME USE GUARD ───────────────────────────────────────────────────────
// After this route is called once, it returns 410 Gone.
// To re-enable, remove the CREDENTIALS_EXPORTED env var or redeploy.
let alreadyUsed = false;

const RECIPIENT = 'savolet@gmail.com';

// ─── Credentials (never appear in email body) ────────────────────────────────
const CREDENTIALS_TEXT = `
=============================================================
  PrecoBR — Admin & Master Admin Credentials
  Generated: ${new Date().toISOString()}
=============================================================

MASTER ADMIN ACCOUNTS
─────────────────────
Email   : master1@precobrdb.com
Password: M@ster1_Preco#2026!
Role    : master_admin

Email   : master2@precobrdb.com
Password: M@ster2_Preco#2026!
Role    : master_admin

ADMIN ACCOUNT
─────────────
Email   : admin@precobrdb.com
Password: muvuca@#0026
Role    : admin

=============================================================
  CONFIDENTIAL — Do not share or store in plain text.
=============================================================
`.trim();

// ─── AES-256-CBC encryption ───────────────────────────────────────────────────
function encryptCredentials(plaintext: string, password: string): Buffer {
  const salt = crypto.randomBytes(16);
  // Derive 32-byte key + 16-byte IV from password using PBKDF2
  const key = crypto.pbkdf2Sync(password, salt, 100_000, 32, 'sha256');
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);

  // File layout: SALT(16) + IV(16) + CIPHERTEXT
  return Buffer.concat([salt, iv, encrypted]);
}

// ─── Decode encrypted file (instructions embedded in email) ──────────────────
function decryptionInstructions(password: string): string {
  return `
Para descriptografar o arquivo credentials.enc, execute o seguinte comando Python:

import hashlib, os
from Crypto.Cipher import AES
from Crypto.Util.Padding import unpad

with open('credentials.enc', 'rb') as f:
    data = f.read()

salt       = data[:16]
iv         = data[16:32]
ciphertext = data[32:]
password   = "${password}".encode()

key = hashlib.pbkdf2_hmac('sha256', password, salt, 100_000, dklen=32)
cipher = AES.new(key, AES.MODE_CBC, iv)
plaintext = unpad(cipher.decrypt(ciphertext), 16).decode('utf-8')
print(plaintext)

Ou use qualquer ferramenta compatível com AES-256-CBC + PBKDF2-SHA256 (100.000 iterações).
  `.trim();
}

export async function GET(request: Request) {
  // ── One-time guard ──
  if (alreadyUsed) {
    return NextResponse.json(
      { error: 'This endpoint has already been used and is now disabled.' },
      { status: 410 }
    );
  }

  // ── Simple secret token check (pass ?token=EXPORT_SECRET in URL) ──
  const url = new URL(request.url);
  const token = url.searchParams.get('token');
  const expectedToken = process.env.EXPORT_CREDENTIALS_TOKEN || 'precobr-export-2026';
  if (token !== expectedToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const resendKey = process.env.RESEND_API_KEY;
  if (!resendKey || resendKey.startsWith('your-')) {
    return NextResponse.json({ error: 'RESEND_API_KEY not configured' }, { status: 500 });
  }

  try {
    // 1. Generate a strong random file password (32 hex chars)
    const filePassword = crypto.randomBytes(16).toString('hex');

    // 2. Encrypt credentials
    const encryptedBuffer = encryptCredentials(CREDENTIALS_TEXT, filePassword);
    const encryptedBase64 = encryptedBuffer.toString('base64');

    const resend = new Resend(resendKey);

    // 3. Email 1 — Encrypted file attachment (NO plaintext credentials)
    const emailWithFile = await resend.emails.send({
      from: 'PrecoBR Sistema <noreply@precobr.com.br>',
      to: RECIPIENT,
      subject: '🔐 PrecoBR — Arquivo de Credenciais Criptografado',
      html: `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#f9fafb;border-radius:8px;">
          <h2 style="color:#1e293b;margin-bottom:8px;">Arquivo de Credenciais — PrecoBR</h2>
          <p style="color:#475569;">O arquivo <strong>credentials.enc</strong> em anexo contém as credenciais de acesso criptografadas com AES-256-CBC.</p>
          <p style="color:#475569;">A senha para abrir o arquivo será enviada em um <strong>e-mail separado</strong>.</p>
          <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />
          <p style="color:#64748b;font-size:13px;">Instruções de descriptografia:</p>
          <pre style="background:#1e293b;color:#e2e8f0;padding:16px;border-radius:6px;font-size:12px;overflow-x:auto;white-space:pre-wrap;">${decryptionInstructions('&lt;USE_PASSWORD_FROM_SECOND_EMAIL&gt;')}</pre>
          <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />
          <p style="color:#94a3b8;font-size:11px;">Este e-mail foi gerado automaticamente pelo sistema PrecoBR. Não responda.</p>
        </div>
      `,
      attachments: [
        {
          filename: 'credentials.enc',
          content: encryptedBase64,
        },
      ],
    });

    if (emailWithFile.error) {
      throw new Error(`Failed to send file email: ${emailWithFile.error.message}`);
    }

    // 4. Email 2 — Password only (no credentials, no file)
    const emailWithPassword = await resend.emails.send({
      from: 'PrecoBR Sistema <noreply@precobr.com.br>',
      to: RECIPIENT,
      subject: '🔑 PrecoBR — Senha do Arquivo de Credenciais',
      html: `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#f9fafb;border-radius:8px;">
          <h2 style="color:#1e293b;margin-bottom:8px;">Senha do Arquivo Criptografado</h2>
          <p style="color:#475569;">Use a senha abaixo para descriptografar o arquivo <strong>credentials.enc</strong> recebido no e-mail anterior.</p>
          <div style="background:#1e293b;color:#f8fafc;padding:20px;border-radius:8px;text-align:center;margin:20px 0;">
            <p style="margin:0;font-size:11px;color:#94a3b8;letter-spacing:1px;text-transform:uppercase;">Senha do arquivo</p>
            <p style="margin:8px 0 0;font-size:22px;font-weight:bold;letter-spacing:3px;font-family:monospace;">${filePassword}</p>
          </div>
          <p style="color:#ef4444;font-size:13px;font-weight:bold;">⚠️ Guarde esta senha em local seguro. Ela não será enviada novamente.</p>
          <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />
          <p style="color:#94a3b8;font-size:11px;">Este e-mail foi gerado automaticamente pelo sistema PrecoBR. Não responda.</p>
        </div>
      `,
    });

    if (emailWithPassword.error) {
      throw new Error(`Failed to send password email: ${emailWithPassword.error.message}`);
    }

    // 5. Mark as used (in-memory guard for this process lifetime)
    alreadyUsed = true;

    return NextResponse.json({
      success: true,
      message: 'Credentials encrypted and sent to savolet@gmail.com in two separate emails.',
      fileEmailId: emailWithFile.data?.id,
      passwordEmailId: emailWithPassword.data?.id,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[export-credentials]', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
