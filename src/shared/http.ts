/** Sunucunun döndürdüğü hata gövdesi (server: ApiError). */
export interface ApiErrorBody {
  code: string;
  message: string;
  fields?: Record<string, string>;
}

/** Sunucudan hata yanıtı geldiğinde fırlatılır. */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;

  constructor(status: number, body: Partial<ApiErrorBody>) {
    super(body.message ?? 'İstek başarısız oldu.');
    this.status = status;
    this.code = body.code ?? 'BILINMEYEN_HATA';
    this.fields = body.fields ?? {};
  }
}

/** Ağ hatası: sunucuya hiç ulaşılamadı. */
export class NetworkError extends Error {
  constructor() {
    super('Sunucuya ulaşılamıyor. İnternet bağlantınızı kontrol edin.');
  }
}

/** JSON yanıtı okur; hata durumunda ApiRequestError fırlatır. */
export async function readJson<T>(response: Response): Promise<T> {
  if (response.status === 204) {
    return undefined as T;
  }
  const text = await response.text();
  const body: unknown = text ? safeParse(text) : undefined;
  if (!response.ok) {
    throw new ApiRequestError(response.status, (body as Partial<ApiErrorBody>) ?? {});
  }
  return body as T;
}

/** fetch'i çağırır; ağ hatasını anlaşılır bir hataya çevirir. */
export async function send(input: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch {
    throw new NetworkError();
  }
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}
