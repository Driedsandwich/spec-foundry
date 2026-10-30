export interface ApiRequest {
  method: string; url: string; headers: Record<string, string | string[] | undefined>; body: string;
}
export interface ApiResult { status: number; body: unknown; headers?: Record<string, string> }
