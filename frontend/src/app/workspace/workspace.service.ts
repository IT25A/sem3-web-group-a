import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

const CHUNK_SIZE = 512 * 1024;

export const MAX_EDIT_SIZE = 1024 * 1024;

export class FileTooLargeError extends Error {}

export class NotTextFileError extends Error {}

export interface Entry {
    name: string;
    type: 'dir' | 'file';
    size: number;
}

export interface ListOptions {
    page?: number;
    pageSize?: number;
    q?: string;
    type?: 'dir' | 'file';
    minSize?: number;
    maxSize?: number;
    sort?: 'name' | 'size';
    order?: 'asc' | 'desc';
}

export interface ListPage {
    path: string;
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    entries: Entry[];
}

export type ProgressFn = (done: number, total: number) => void;

@Injectable({ providedIn: 'root' })
export class WorkspaceService {
    private http = inject(HttpClient);

    async list(path: string, options: ListOptions = {}): Promise<ListPage> {
        const params: Record<string, string | number> = { path };
        for (const [key, value] of Object.entries(options)) {
            if (value !== undefined && value !== '') params[key] = value;
        }

        const res = await firstValueFrom(this.http.get<Partial<ListPage>>('/api/fs/list', { params }));
        return {
            path: res.path ?? path,
            page: res.page ?? 1,
            pageSize: res.pageSize ?? options.pageSize ?? 50,
            total: res.total ?? 0,
            totalPages: res.totalPages ?? 1,
            entries: res.entries ?? [],
        };
    }

    async mkdir(path: string): Promise<void> {
        await firstValueFrom(this.http.post('/api/fs/mkdir', { path }));
    }

    async remove(path: string): Promise<void> {
        await firstValueFrom(this.http.delete('/api/fs/entry', { params: { path } }));
    }

    async upload(file: File, dir: string, onProgress: ProgressFn): Promise<void> {
        const path = dir ? `${dir}/${file.name}` : file.name;
        const total = file.size;
        let offset = 0;
        let failures = 0;
        let conflicts = 0;
        let done = false;

        while (!done) {
            const chunk = file.slice(offset, Math.min(offset + CHUNK_SIZE, total));
            try {
                const res = await firstValueFrom(
                    this.http.put<{ received: number }>('/api/fs/upload', chunk, {
                        params: { path, offset, total },
                        headers: { 'Content-Type': 'application/octet-stream' },
                    }),
                );
                offset = res.received;
                failures = 0;
                onProgress(offset, total);
                done = offset >= total;
            } catch (e) {
                if (e instanceof HttpErrorResponse) {
                    // server expected a different offset, resend
                    if (e.status === 409 && typeof e.error?.received === 'number' && ++conflicts <= 5) {
                        offset = e.error.received;
                        continue;
                    }
                    if (e.status >= 400 && e.status < 500) throw e;
                }
                if (++failures >= 3) throw e;
            }
        }
    }

    async download(path: string, name: string, size: number, onProgress: ProgressFn): Promise<void> {
        const parts: Blob[] = [];
        let offset = 0;

        while (offset < size) {
            const end = Math.min(offset + CHUNK_SIZE, size) - 1;
            const res = await firstValueFrom(
                this.http.get('/api/fs/download', {
                    params: { path },
                    headers: { Range: `bytes=${offset}-${end}` },
                    responseType: 'blob',
                    observe: 'response',
                }),
            );
            const blob = res.body;
            if (!blob || blob.size === 0) throw new Error('Empty response');

            parts.push(blob);
            offset += blob.size;
            onProgress(offset, size);
        }

        const url = URL.createObjectURL(new Blob(parts));
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }

    async readText(path: string): Promise<{ text: string; size: number }> {
        const parts: Uint8Array[] = [];
        let offset = 0;
        let total = Number.POSITIVE_INFINITY;

        while (offset < total) {
            let res: HttpResponse<ArrayBuffer>;
            try {
                res = await firstValueFrom(
                    this.http.get('/api/fs/download', {
                        params: { path },
                        headers: { Range: `bytes=${offset}-${offset + CHUNK_SIZE - 1}` },
                        responseType: 'arraybuffer',
                        observe: 'response',
                    }),
                );
            } catch (e) {
                if (offset === 0 && e instanceof HttpErrorResponse && e.status === 416) break;
                throw e;
            }

            const match = /\/(\d+)$/.exec(res.headers.get('Content-Range') ?? '');
            if (!match) throw new Error('Response is missing Content-Range');
            total = Number(match[1]);
            if (total > MAX_EDIT_SIZE) throw new FileTooLargeError();

            const chunk = new Uint8Array(res.body ?? new ArrayBuffer(0));
            if (chunk.length === 0) break;
            parts.push(chunk);
            offset += chunk.length;
        }

        const all = new Uint8Array(offset);
        let position = 0;
        for (const part of parts) {
            all.set(part, position);
            position += part.length;
        }

        let text: string;
        try {
            text = new TextDecoder('utf-8', { fatal: true }).decode(all);
        } catch {
            throw new NotTextFileError();
        }
        if (text.includes('\u0000')) throw new NotTextFileError();

        return { text, size: offset };
    }

    async saveText(path: string, text: string): Promise<void> {
        const slash = path.lastIndexOf('/');
        const dir = slash < 0 ? '' : path.slice(0, slash);
        const name = path.slice(slash + 1);
        await this.upload(new File([text], name), dir, () => {});
    }
}
