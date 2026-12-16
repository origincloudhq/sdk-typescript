import type { ClientBase as Client } from "./client.js";
import { readLimitedBytes } from "./credentials.js";
import { OriginCloudError, errorFromResponse } from "./errors.js";
import { pathName } from "./names.js";

/** The header that carries the consistency token, in responses and in requests. */
export const CONSISTENCY_TOKEN_HEADER = "Origin-Consistency-Token";

/** The most of a response body that is read. */
const MAX_RESPONSE_BYTES = 32 << 20;

const FIRST_RETRY_DELAY_MS = 200;
const MAX_RETRY_DELAY_MS = 10_000;

/** What every method takes besides its request. */
export interface CallOptions {
  /** Stops the call, and its retries, when aborted. */
  signal?: AbortSignal;
}

/** The HTTP methods the APIs' bindings use. */
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** One call of a service's method, as its HTTP binding sends it. Generated clients build it. */
export interface Request {
  method: HttpMethod;
  /** The escaped path, from the root. */
  path: string;
  query?: URLSearchParams;
  /** Sent as JSON when not undefined. */
  body?: unknown;
  /**
   * Whether sending the call twice has the effect of sending it once: a
   * read, or a mutation with a request id. Only an idempotent call is
   * retried.
   */
  idempotent?: boolean;
  /**
   * Whether to send the call without the client's credentials, to a method
   * that authenticates no caller, such as the security token service's: it
   * then works with none.
   */
  unauthenticated?: boolean;
}

/**
 * A `google.api.HttpBody`: the answer of a method that answers with a file
 * rather than JSON, such as a download, as the server sent it.
 */
export interface HttpBody {
  /** The file's media type, the answer's Content-Type, such as `application/pdf`. */
  contentType: string;
  /** The file's bytes, which `new Blob([data], { type: contentType })` makes a `Blob` of. */
  data: Uint8Array<ArrayBuffer>;
}

/** An answer of 200, before it is read as JSON or handed over as a file. */
interface Answer {
  contentType: string | null;
  bytes: Uint8Array<ArrayBuffer>;
}

/** A call that got no answer: the connection failed or broke off. */
class TransportError extends Error {
  constructor(cause: unknown) {
    super(`origincloud: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    this.name = "TransportError";
  }
}

/** The endpoint of one service, which its generated client sends calls to. */
export class Service {
  /** The client the service's calls go through. */
  readonly client: Client;
  /** The base URL, without a trailing slash. */
  readonly base: string;
  /**
   * The service's shortcode, such as `pvs`: its host's first label, and the
   * service a full resource name in a path field must name.
   */
  readonly shortcode: string;

  constructor(client: Client, base: string, shortcode: string) {
    this.client = client;
    this.base = base.replace(/\/+$/, "");
    this.shortcode = shortcode;
  }

  /**
   * The relative name `value`, the path field `field` of a call to this
   * service, stands for: `value` itself, or the relative name of a full
   * resource name it is. Generated clients call it, and send the relative
   * name in the path and in the body alike.
   *
   * `services` are the short codes of the services whose full names the
   * field takes: the service of the type the field refers to, such as
   * `resourcemanager` for a billing account's `parent` (`organizations/*`),
   * `"*"` for a field referring to any type, or none for this service's own.
   * A full name of one of them, such as
   * `//resourcemanager.origincloudapis.eu/organizations/o`, stands for its
   * relative name. A full name of another service, one with a regional or
   * zonal host or an API version, a URN, a URL or a malformed full name is
   * refused with a `FullNameError` naming the hosts the field takes.
   */
  relativeName(field: string, value: string | undefined, services: readonly string[] = []): string {
    return pathName(this.shortcode, services, field, value ?? "");
  }

  /**
   * `value`, the path field `field` of a call to this service, as the path
   * segments of the request: its {@link relativeName}, checked against
   * `pattern` and escaped as the function {@link pathValue} does.
   */
  pathValue(field: string, value: string | undefined, pattern: string, services: readonly string[] = []): string {
    return pathValue(field, this.relativeName(field, value, services), pattern);
  }

  /**
   * Sends `request`, retrying it while that is safe and the answer allows
   * it, and returns the answer's JSON.
   */
  async call<T>(request: Request, options: CallOptions = {}): Promise<T> {
    const text = new TextDecoder().decode((await this.retrying(request, "application/json", options)).bytes);
    if (text.trim() === "") return {} as T;
    try {
      return JSON.parse(text) as T;
    } catch (err) {
      throw new Error(`origincloud: reading the response to ${request.method} ${request.path}: ${String(err)}`, {
        cause: err,
      });
    }
  }

  /**
   * Sends `request` to a method that answers with a file rather than JSON
   * (a `google.api.HttpBody`), retrying it as {@link call} does, and returns
   * the file: its bytes as they came, never read as JSON, and their content
   * type. An error is still the API's JSON, thrown as an
   * {@link OriginCloudError}.
   */
  async download(request: Request, options: CallOptions = {}): Promise<HttpBody> {
    const answer = await this.retrying(request, "*/*", options);
    return { contentType: answer.contentType ?? "application/octet-stream", data: answer.bytes };
  }

  /** Sends `request` until it is answered with a 200, it fails for good or retrying it isn't safe. */
  private async retrying(request: Request, accept: string, options: CallOptions): Promise<Answer> {
    const body = request.body === undefined ? undefined : JSON.stringify(request.body);
    const { signal } = options;
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.send(request, accept, body, signal);
      } catch (err) {
        if (signal?.aborted) throw signal.reason;
        if (!request.idempotent || attempt >= this.client.maxAttempts) throw err;
        const delay = retryDelay(err, attempt);
        if (delay === undefined) throw err;
        try {
          await sleep(delay, signal);
        } catch {
          throw signal?.reason ?? err;
        }
      }
    }
  }

  /** One attempt, answering with the body of a 200. */
  private async send(
    request: Request,
    accept: string,
    body: string | undefined,
    signal: AbortSignal | undefined,
  ): Promise<Answer> {
    let url = this.base + request.path;
    const query = request.query?.toString();
    if (query) url += "?" + query;

    const headers: Record<string, string> = { Accept: accept };
    if (!request.unauthenticated) {
      headers["Authorization"] = "Bearer " + (await this.client.credentials.token(signal));
    }
    if (this.client.userAgent) headers["User-Agent"] = this.client.userAgent;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const held = this.client.consistencyToken;
    if (held) headers[CONSISTENCY_TOKEN_HEADER] = held;

    const init: RequestInit = { method: request.method, headers };
    if (body !== undefined) init.body = body;
    if (signal) init.signal = signal;

    let response: Response;
    let answer: { bytes: Uint8Array<ArrayBuffer>; truncated: boolean };
    try {
      const fetchImpl = this.client.fetch;
      // Called on globalThis, so that an unbound `window.fetch` works too.
      response = await (fetchImpl ?? globalThis.fetch).call(globalThis, url, init);
    } catch (err) {
      throw new TransportError(err);
    }
    // A failed mutation may still have applied a command: its token comes
    // back either way.
    const answered = response.headers.get(CONSISTENCY_TOKEN_HEADER);
    if (answered) this.client.consistencyToken = answered;
    try {
      answer = await readLimitedBytes(response, MAX_RESPONSE_BYTES);
    } catch (err) {
      throw new TransportError(err);
    }
    if (response.status !== 200) {
      throw errorFromResponse(response.status, new TextDecoder().decode(answer.bytes));
    }
    if (answer.truncated) {
      throw new Error(
        `origincloud: reading the response to ${request.method} ${request.path}: it is larger than ${MAX_RESPONSE_BYTES} bytes`,
      );
    }
    return { contentType: response.headers.get("Content-Type"), bytes: answer.bytes };
  }
}

/**
 * Whether `err` may go away if the call is sent again, and how long to
 * wait before attempt + 1: what the answer asks for, or a jittered delay
 * that doubles with each attempt. `undefined` when it won't go away.
 */
function retryDelay(err: unknown, attempt: number): number | undefined {
  let asked = 0;
  if (err instanceof OriginCloudError) {
    if (!err.retryable) return undefined;
    asked = err.retryDelayMs;
  } else if (!(err instanceof TransportError)) {
    return undefined;
  }
  let backoff = FIRST_RETRY_DELAY_MS * 2 ** (attempt - 1);
  if (!(backoff <= MAX_RETRY_DELAY_MS)) backoff = MAX_RETRY_DELAY_MS;
  backoff = backoff / 2 + Math.random() * (backoff / 2);
  return Math.max(asked, backoff);
}

function sleep(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * The fields of `message` as query parameters, by their JSON paths,
 * leaving out the fields named by `skip` and fields at their default
 * value. A generated client sends the fields its method's path and body
 * don't carry this way.
 */
export function query(message: object, skip: readonly string[] = []): URLSearchParams {
  const params = new URLSearchParams();
  flatten(params, "", JSON.parse(JSON.stringify(message)) as Record<string, unknown>, skip);
  params.sort();
  return params;
}

function flatten(params: URLSearchParams, prefix: string, fields: Record<string, unknown>, skip: readonly string[]): void {
  for (const [name, value] of Object.entries(fields)) {
    const path = prefix + name;
    if (skip.includes(path)) continue;
    if (Array.isArray(value)) {
      for (const element of value) params.append(path, queryScalar(path, element));
    } else if (typeof value === "object" && value !== null) {
      flatten(params, path + ".", value as Record<string, unknown>, skip);
    } else if (value !== null && value !== "" && value !== 0 && value !== false) {
      params.set(path, queryScalar(path, value));
    }
  }
}

function queryScalar(path: string, value: unknown): string {
  switch (typeof value) {
    case "string":
      return value;
    case "number":
    case "boolean":
      return String(value);
    default:
      throw new Error(`origincloud: ${path} can't be sent as a query parameter`);
  }
}

/**
 * `value`, a relative resource name, as the path segments of a request,
 * checking it has the form `pattern` gives it: the same segments, where a
 * `*` in the pattern stands for any one non-empty segment. `field` names it
 * in the error. {@link Service.pathValue} also takes a full resource name
 * of its service.
 */
export function pathValue(field: string, value: string | undefined, pattern: string): string {
  if (!matches(value ?? "", pattern)) {
    throw new Error(`origincloud: ${field} must have the form ${pattern}, got ${JSON.stringify(value ?? "")}`);
  }
  return (value ?? "").split("/").map(encodeURIComponent).join("/");
}

/** Whether `value` has the form `pattern` gives it, as {@link pathValue} takes it. */
export function matches(value: string, pattern: string): boolean {
  const got = value.split("/");
  const want = pattern.split("/");
  return (
    got.length === want.length &&
    // A dot segment would move the request to another path, which the
    // server would act on instead.
    want.every((segment, i) => (segment === "*" ? got[i] !== "" && got[i] !== "." && got[i] !== ".." : got[i] === segment))
  );
}

/**
 * Which of a method's HTTP bindings a request is sent with: the index of
 * the first of `bindings`, the path patterns of each by field, whose fields
 * all have their pattern's form in `values`, the request's path fields by
 * their JSON path. A binding without path fields matches only when all of
 * `values` are empty.
 *
 * Throws an invalid-argument {@link OriginCloudError}, naming each field
 * and the patterns it takes, when none matches.
 */
export function selectBinding(
  values: Readonly<Record<string, string>>,
  bindings: readonly Readonly<Record<string, string>>[],
): number {
  const index = bindings.findIndex((binding) => {
    const patterns = Object.entries(binding);
    if (patterns.length === 0) return Object.values(values).every((v) => v === "");
    return patterns.every(([field, pattern]) => matches(values[field] ?? "", pattern));
  });
  if (index >= 0) return index;

  const optional = bindings.some((binding) => Object.keys(binding).length === 0);
  const fieldViolations = Object.entries(values).map(([field, value]) => {
    const patterns = [...new Set(bindings.flatMap((binding) => binding[field] ?? []))];
    const form = `${optional ? "be empty or " : ""}have the form ${patterns.join(" or ")}`;
    return { field, description: `must ${form}, got ${JSON.stringify(value)}` };
  });
  throw new OriginCloudError({
    status: "INVALID_ARGUMENT",
    reason: "BAD_REQUEST",
    message: fieldViolations.map((v) => `${v.field} ${v.description}`).join("; "),
    fieldViolations,
  });
}

/** A new random request id, a UUID, for a mutation whose caller left its request id empty. */
export function newRequestId(): string {
  const crypto = globalThis.crypto;
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // randomUUID exists only in secure contexts; a page served over plain
  // HTTP still has getRandomValues.
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
