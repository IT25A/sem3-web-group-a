import { Injectable, inject, signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';

export interface RecentFile {
    path: string;
    name: string;
    size: number;
    openedAt: number;
}

const MAX_ENTRIES = 10;

function isRecentFile(value: unknown): value is RecentFile {
    if (typeof value !== 'object' || value === null) return false;
    const v = value as Record<string, unknown>;
    return (
        typeof v['path'] === 'string' &&
        typeof v['name'] === 'string' &&
        typeof v['size'] === 'number' &&
        typeof v['openedAt'] === 'number'
    );
}

@Injectable({ providedIn: 'root' })
export class RecentFilesService {
    private auth = inject(AuthService);

    readonly files = signal<RecentFile[]>([]);

    load(): void {
        this.files.set(this.read());
    }

    record(file: { path: string; name: string; size: number }): void {
        const list = this.read().filter((f) => f.path !== file.path);
        list.unshift({ ...file, openedAt: Date.now() });
        this.write(list.slice(0, MAX_ENTRIES));
    }

    remove(path: string): void {
        this.write(this.read().filter((f) => f.path !== path));
    }

    clear(): void {
        this.write([]);
    }

    private key(): string | null {
        const user = this.auth.user();
        return user ? `draft-space.recent-files.${user}` : null;
    }

    private read(): RecentFile[] {
        const key = this.key();
        if (!key) return [];
        try {
            const raw = localStorage.getItem(key);
            const parsed: unknown = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed.filter(isRecentFile) : [];
        } catch {
            return [];
        }
    }

    private write(list: RecentFile[]): void {
        this.files.set(list);
        const key = this.key();
        if (!key) return;
        try {
            localStorage.setItem(key, JSON.stringify(list));
        } catch {
            // storage full or restricted ? tracking only until page reload
        }
    }
}
