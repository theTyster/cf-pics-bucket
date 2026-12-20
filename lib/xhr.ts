import { ApiError } from "./apiError";

// How long an upload may go without a single byte leaving the phone before we
// call it stalled. Mobile connections do this silently: the request stays
// "open" for ever and nothing errors. Giving up lets the caller try again.
const STALL_MS = 45_000;
// Once every byte is sent, how long the server gets to answer.
const RESPONSE_MS = 90_000;

interface SendOptions {
  method: "POST" | "PUT";
  url: string;
  body: Blob | FormData;
  onBytes?: (sent: number) => void;
}

// One upload request. XMLHttpRequest rather than fetch because it is still the
// only way to watch bytes leave the browser, which is what both the progress
// bar and the stall check are built on.
//
// Rejects with an ApiError whose status says what to do next: 5xx (including
// the 504 used for a stall and the 502 for a dropped connection) is worth
// retrying, 4xx is final.
export function xhrSend<T>({ method, url, body, onBytes }: SendOptions): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.responseType = "json";

    let lastActivity = Date.now();
    let allSent = false;
    const watchdog = window.setInterval(() => {
      const quietFor = Date.now() - lastActivity;
      if (quietFor > (allSent ? RESPONSE_MS : STALL_MS)) xhr.abort();
    }, 5000);
    const settle = () => window.clearInterval(watchdog);

    xhr.upload.onprogress = (event) => {
      lastActivity = Date.now();
      onBytes?.(event.loaded);
    };
    xhr.upload.onload = () => {
      lastActivity = Date.now();
      allSent = true;
    };
    xhr.onabort = () => {
      settle();
      reject(new ApiError("The connection stalled.", 504));
    };
    xhr.onerror = () => {
      settle();
      reject(new ApiError("The connection dropped mid-upload.", 502));
    };
    xhr.onload = () => {
      settle();
      const data = xhr.response as (T & { error?: string }) | null;
      if (xhr.status >= 200 && xhr.status < 300 && data) resolve(data);
      else reject(new ApiError(data?.error ?? "That didn't upload.", xhr.status || 502));
    };

    xhr.send(body);
  });
}

// Retries the failures that might be passing (a dropped or stalled connection,
// a 5xx); a 4xx means the server has said no and asking again won't change it.
export async function withRetry<T>(attempts: number, work: () => Promise<T>, onRetry?: () => void): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) {
      onRetry?.();
      await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** (attempt - 1)));
    }
    try {
      return await work();
    } catch (err) {
      if (err instanceof ApiError && err.status < 500) throw err;
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new ApiError("That didn't upload.", 502);
}

// For work with no network in it (reading a photo off the phone's storage) that
// can simply never come back.
export function withTimeout<T>(ms: number, message: string, work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new ApiError(message, 408)), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}
