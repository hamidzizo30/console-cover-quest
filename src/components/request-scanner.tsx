import { Camera, Check, FileImage, LoaderCircle, QrCode, ScanLine, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { EmptyState, StatusBanner } from "@/components/game-shelf";
import { saveScannedRequest } from "@/functions/admin.functions";
import { addLocalRequest } from "@/lib/local-data";
import { decodeRequestQr } from "@/lib/request-qr";
import { formatDateTime } from "@/lib/consoles";
import type { AdminRequest } from "@/lib/types";
import { friendlyError } from "@/lib/validation";

type ScannerInstance = import("html5-qrcode").Html5Qrcode;

export function RequestScanner({
  catalogId,
  mode,
  onSaved,
}: {
  catalogId: string;
  mode: "cloud" | "local";
  onSaved: (request: AdminRequest) => void;
}) {
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<AdminRequest | null>(null);
  const [manualCode, setManualCode] = useState("");
  const cameraRef = useRef<ScannerInstance | null>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    return () => {
      const scanner = cameraRef.current;
      if (scanner) void scanner.stop().catch(() => undefined);
    };
  }, []);

  async function stopCamera() {
    const scanner = cameraRef.current;
    cameraRef.current = null;
    setScanning(false);
    if (!scanner) return;
    try {
      await scanner.stop();
      scanner.clear();
    } catch {
      // The camera may already be stopped after a successful scan.
    }
  }

  async function saveCode(code: string) {
    if (savingRef.current) return;
    savingRef.current = true;
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      const decoded = decodeRequestQr(code);
      if (decoded.catalogId !== catalogId) {
        throw new Error("This request belongs to a different admin catalog");
      }
      let request = decoded.request;
      if (mode === "cloud") {
        request = await saveScannedRequest({
          data: {
            catalogId,
            requestId: request.id,
            customerName: request.customerName,
            customerPhone: request.customerPhone,
            createdAt: request.createdAt,
            items: request.items.map((item) => ({
              consoleId: item.consoleId,
              gameTitle: item.gameTitle,
            })),
          },
        });
      } else {
        addLocalRequest(catalogId, request);
      }
      await stopCamera();
      setSaved(request);
      onSaved(request);
    } catch (cause) {
      setError(friendlyError(cause, "Could not read this request QR code"));
    } finally {
      savingRef.current = false;
      setBusy(false);
    }
  }

  async function startCamera() {
    setError(null);
    setSaved(null);
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const scanner = new Html5Qrcode("admin-request-camera", { verbose: false });
      cameraRef.current = scanner;
      setScanning(true);
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (code) => void saveCode(code),
        () => undefined,
      );
    } catch (cause) {
      cameraRef.current = null;
      setScanning(false);
      setError(
        friendlyError(
          cause,
          "Camera access is unavailable. Allow camera permission or choose a QR image instead.",
        ),
      );
    }
  }

  async function scanImage(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    setSaved(null);
    let scanner: ScannerInstance | null = null;
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      scanner = new Html5Qrcode("admin-request-file-reader", { verbose: false });
      const code = await scanner.scanFile(file, true);
      await saveCode(code);
    } catch (cause) {
      setError(friendlyError(cause, "No readable Game Shelf QR code was found in that image"));
    } finally {
      scanner?.clear();
      setBusy(false);
      savingRef.current = false;
    }
  }

  return (
    <section className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
      <div className="rounded-3xl border bg-card p-5 shadow-sm sm:p-6">
        <div className="flex items-center gap-2">
          <ScanLine className="size-5 text-primary" />
          <h2 className="font-display text-xl font-bold">Scan a customer request</h2>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Point your phone camera at the customer’s QR code. Their name, phone and games are saved
          here immediately.
        </p>

        <div className="relative mt-5 aspect-square overflow-hidden rounded-3xl border bg-secondary">
          <div id="admin-request-camera" className="size-full" />
          {!scanning && (
            <div className="absolute inset-0 grid place-items-center p-8 text-center">
              <div>
                <QrCode className="mx-auto size-12 text-primary" />
                <p className="mt-3 text-sm text-muted-foreground">The camera preview opens here.</p>
              </div>
            </div>
          )}
          {busy && (
            <div className="absolute inset-0 grid place-items-center bg-card/85">
              <LoaderCircle className="size-8 animate-spin text-primary" />
            </div>
          )}
        </div>
        <div id="admin-request-file-reader" className="hidden" />

        {error && (
          <div className="mt-4">
            <StatusBanner tone="error" onDismiss={() => setError(null)}>
              {error}
            </StatusBanner>
          </div>
        )}

        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => (scanning ? void stopCamera() : void startCamera())}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-60"
          >
            {scanning ? <X className="size-4" /> : <Camera className="size-4" />}
            {scanning ? "Stop camera" : "Scan with camera"}
          </button>
          <label className="inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border bg-background px-4 font-semibold hover:bg-accent">
            <FileImage className="size-4" /> Choose QR image
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              disabled={busy}
              onChange={(event) => {
                void scanImage(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>
        </div>

        <details className="mt-4 rounded-2xl border bg-background p-4">
          <summary className="cursor-pointer text-sm font-semibold">Paste a request code instead</summary>
          <textarea
            value={manualCode}
            onChange={(event) => setManualCode(event.target.value)}
            rows={3}
            className="mt-3 w-full resize-none rounded-xl border bg-card p-3 font-mono text-xs"
            placeholder="GS1…"
            aria-label="Request code"
          />
          <button
            type="button"
            disabled={busy || !manualCode.trim()}
            onClick={() => void saveCode(manualCode)}
            className="mt-2 rounded-xl bg-secondary px-4 py-2 text-sm font-semibold disabled:opacity-50"
          >
            Save pasted request
          </button>
        </details>
      </div>

      <div>
        {saved ? (
          <div className="rounded-3xl border bg-card p-6 shadow-sm">
            <span className="grid size-12 place-items-center rounded-2xl bg-primary text-primary-foreground">
              <Check className="size-6" />
            </span>
            <h2 className="mt-4 font-display text-xl font-bold">Request saved on this phone</h2>
            <p className="mt-1 text-sm text-muted-foreground">{formatDateTime(saved.createdAt)}</p>
            <dl className="mt-5 space-y-2 rounded-2xl bg-background p-4 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Customer</dt>
                <dd className="font-semibold">{saved.customerName}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Phone</dt>
                <dd className="font-semibold">{saved.customerPhone}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Games</dt>
                <dd className="font-semibold">{saved.items.length}</dd>
              </div>
            </dl>
            <ul className="mt-4 space-y-2 text-sm">
              {saved.items.map((item) => (
                <li key={`${item.consoleId}:${item.gameTitle}`} className="flex gap-2">
                  <span className="w-16 shrink-0 font-bold uppercase text-primary">{item.consoleId}</span>
                  <span>{item.gameTitle}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <EmptyState
            title="Ready for a customer QR"
            description="The scanned request will appear here and in the Requests tab with its date and time."
            icon={<ScanLine className="size-6" />}
          />
        )}
      </div>
    </section>
  );
}
