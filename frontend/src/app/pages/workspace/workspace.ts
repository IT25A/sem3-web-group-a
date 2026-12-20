import { Component, OnInit, inject, input, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Entry, ListOptions, WorkspaceService } from '../../workspace/workspace.service';

const PAGE_SIZE = 20;

interface TreeNode {
    name: string;
    path: string;
    type: 'dir' | 'file';
    size: number;
    expanded: boolean;
    loaded: boolean;
    children: TreeNode[];
    total: number;
    pages: number;
    totalPages: number;
}

interface Row {
    key: string;
    node: TreeNode;
    depth: number;
    more: boolean;
}

@Component({
    selector: 'app-workspace',
    imports: [FormsModule, RouterLink],
    styleUrls: ['./workspace.css'],
    template: `
    <h1>Workspace</h1>

    <div class="toolbar">
      <span>Source Path: <strong>/{{ selectedDir() }}</strong></span>
      <button (click)="selectRoot()">Go up to root</button>
      <input type="file" multiple (change)="onFiles($event)" [disabled]="busy()">
      <form (ngSubmit)="createFolder()" class="mkdir">
        <input name="folder" [(ngModel)]="newFolder" placeholder="New Folder" [disabled]="busy()">
        <button type="submit" [disabled]="busy()">Create</button>
      </form>
    </div>

    <form class="filters" (change)="applyFilters()">
        <input name="q" [(ngModel)]="filter.q" placeholder="Name contains">
        <select name="type" [(ngModel)]="filter.type" aria-label="Typ">
            <option value="">Files and Folders</option>
            <option value="file">Files only</option>
            <option value="dir">Folders only</option>
        </select>
        <input name="minKb" type="number" min="0" [(ngModel)]="filter.minKb" placeholder="Min. KB">
        <input name="maxKb" type="number" min="0" [(ngModel)]="filter.maxKb" placeholder="Max. KB">
        <select name="sort" [(ngModel)]="filter.sort" aria-label="Sorting criteria">
            <option value="name">by name</option>
            <option value="size">by size</option>
        </select>
        <select name="order" [(ngModel)]="filter.order" aria-label="Order">
            <option value="asc">ascending</option>
            <option value="desc">descending</option>
        </select>
        <button type="button" (click)="resetFilters()" [disabled]="busy()">Clear selection</button>
    </form>
    @if (filterActive()) {
        <p class="hint">
            Filtering enabled
        </p>
    }
    
    @if (progress(); as p) {
      <p class="progress">
        {{ p.label }}: <progress [value]="p.percent" max="100"></progress> {{ p.percent }} %
      </p>
    }
    @if (error()) {
      <p class="error">{{ error() }}</p>
    }

    <ul class="tree">
      @for (row of rows(); track row.key) {
          @if(row.more){
              <li [style.padding-left.rem]="row.depth * 1.25">
                  <button (click)="loadMore(row.node)" [disabled]="busy()">
                      Show more... ({{ row.node.children.length }} of {{ row.node.total }})
                  </button>
              </li>
          } @else {
            <li
              [style.padding-left.rem]="row.depth * 1.25"
              [class.selected]="row.node.type === 'dir' && row.node.path === selectedDir()"
              [class.highlight]="row.node.path === highlighted()"
            >
              @if (row.node.type === 'dir') {
                <button class="link" (click)="toggle(row.node)">
                  {{ row.node.expanded ? '▾' : '▸' }} 📁 {{ row.node.name }}
                </button>
              } @else {
                <a [routerLink]="['/editor']" [queryParams]="{ path: row.node.path }" title="Open in editor">
                  📄 {{ row.node.name }}
                </a>
                <span class="size">{{ formatSize(row.node.size) }}</span>
                <button (click)="download(row.node)" [disabled]="busy()">Download</button>
              }
              <button (click)="remove(row.node)" [disabled]="busy()">Delete</button>
            </li>
          }
      } @empty {
        <li>Nothing here yet. Upload a file or create a new folder.</li>
      }
    </ul>
  `,
})
export class Workspace implements OnInit {
    private ws = inject(WorkspaceService);

    private root: TreeNode = {
        name: '',
        path: '',
        type: 'dir',
        size: 0,
        expanded: true,
        loaded: false,
        children: [],
        total: 0,
        pages: 1,
        totalPages: 0
    };

    private options: ListOptions = {};

    path = input<string>();

    filter = {
        q: '',
        type: '' as '' | 'file' | 'dir',
        minKb: null as number | null,
        maxKb: null as number | null,
        sort: 'name' as 'name' | 'size',
        order: 'asc' as 'asc' | 'desc',
    };

    rows = signal<Row[]>([]);
    selectedDir = signal('');
    highlighted = signal<string | null>(null);
    filterActive = signal(false);
    progress = signal<{ label: string; percent: number } | null>(null);
    error = signal('');
    busy = signal(false);
    newFolder = '';

    async ngOnInit() {
        await this.run(async () => {
            await this.refresh(this.root);

            const target = this.path();
            if (target) {
                try {
                    await this.reveal(target);
                } catch {}
            }
            this.rebuild();
        });
    }

    selectRoot() {
        this.selectedDir.set('');
    }

    async toggle(node: TreeNode) {
        this.selectedDir.set(node.path);
        await this.run(async () => {
            if (!node.loaded) await this.refresh(node);
            node.expanded = !node.expanded;
            this.rebuild();
        });
    }

    async loadMore(node: TreeNode) {
        await this.run(async () => {
            await this.loadNextPage(node);
            this.rebuild();
        });
    }

    async applyFilters() {
        const f = this.filter;
        this.options = {
            q: f.q.trim() || undefined,
            type: f.type || undefined,
            minSize: f.minKb != null ? Math.round(f.minKb * 1024) : undefined,
            maxSize: f.maxKb != null ? Math.round(f.maxKb * 1024) : undefined,
            sort: f.sort,
            order: f.order,
        };
        this.filterActive.set(
            !!this.options.q ||
            !!this.options.type ||
            this.options.minSize !== undefined ||
            this.options.maxSize !== undefined,
        );

        await this.run(async () => {
            this.resetPages(this.root);
            await this.reload();
        });
    }

    async resetFilters() {
        this.filter = { q: '', type: '', minKb: null, maxKb: null, sort: 'name', order: 'asc' };
        await this.applyFilters();
    }

    async onFiles(event: Event) {
        const input = event.target as HTMLInputElement;
        const files = Array.from(input.files ?? []);
        input.value = '';

        await this.run(async () => {
            const dir = this.selectedDir();
            for (const file of files) {
                this.progress.set({ label: file.name, percent: 0 });
                await this.ws.upload(file, dir, (done, total) =>
                    this.progress.set({ label: file.name, percent: total ? Math.round((done * 100) / total) : 100 }),
                );
            }
            await this.reload();
        });
    }

    async download(node: TreeNode) {
        await this.run(async () => {
            this.progress.set({ label: node.name, percent: 0 });
            await this.ws.download(node.path, node.name, node.size, (done, total) =>
                this.progress.set({ label: node.name, percent: total ? Math.round((done * 100) / total) : 100 }),
            );
        });
    }

    async createFolder() {
        const name = this.newFolder.trim();
        if (!name) return;

        await this.run(async () => {
            const dir = this.selectedDir();
            await this.ws.mkdir(dir ? `${dir}/${name}` : name);
            this.newFolder = '';
            await this.reload();
        });
    }

    async remove(node: TreeNode) {
        const what = node.type === 'dir' ? `Folder "${node.name} including all contents."` : `File "${node.name}"`;
        if (!confirm(`Do you really want to delete ${what}?`)) return;

        await this.run(async () => {
            await this.ws.remove(node.path);
            const selected = this.selectedDir();
            if (selected === node.path || selected.startsWith(node.path + '/')) {
                this.selectedDir.set('');
            }
            await this.reload();
        });
    }

    formatSize(bytes: number): string {
        if (bytes < 1024) return `${bytes} B`;
        const units = ['KB', 'MB', 'GB', 'TB'];
        let value = bytes / 1024;
        let i = 0;
        while (value >= 1024 && i < units.length - 1) {
            value /= 1024;
            i++;
        }
        return `${value.toFixed(value < 10 ? 1 : 0)} ${units[i]}`;
    }

    private toNode(parent: TreeNode, e: Entry): TreeNode {
        return {
            name: e.name,
            path: parent.path ? `${parent.path}/${e.name}` : e.name,
            type: e.type,
            size: e.size,
            expanded: false,
            loaded: false,
            children: [],
            total: 0,
            pages: 1,
            totalPages: 1,
        };
    }

    private async refresh(node: TreeNode): Promise<void> {
        const old = new Map(node.children.map((c) => [c.name, c]));
        const entries: Entry[] = [];
        let loadedPages = 0;

        for (let page = 1; page <= Math.max(node.pages, 1); page++) {
            const res = await this.ws.list(node.path, { ...this.options, page, pageSize: PAGE_SIZE });
            entries.push(...res.entries);
            node.total = res.total;
            node.totalPages = res.totalPages;
            loadedPages = page;
            if (page >= res.totalPages) break;
        }
        node.pages = loadedPages;

        node.children = entries.map((e) => {
            const prev = old.get(e.name);
            if (prev && prev.type === e.type) {
                prev.size = e.size;
                return prev;
            }
            return this.toNode(node, e);
        });
        node.loaded = true;

        for (const child of node.children) {
            if (child.type === 'dir' && child.expanded) await this.refresh(child);
        }
    }

    private async loadNextPage(node: TreeNode): Promise<void> {
        const res = await this.ws.list(node.path, { ...this.options, page: node.pages + 1, pageSize: PAGE_SIZE });
        node.children.push(...res.entries.map((e) => this.toNode(node, e)));
        node.pages += 1;
        node.total = res.total;
        node.totalPages = res.totalPages;
    }

    private resetPages(node: TreeNode): void {
        node.pages = 1;
        node.children.forEach((child) => this.resetPages(child));
    }

    private async reveal(path: string): Promise<void> {
        let node = this.root;
        for (const segment of path.split('/').filter(Boolean)) {
            if (!node.loaded) await this.refresh(node);

            const next = node.children.find((c) => c.name === segment);
            if (!next) return;

            if (next.type === 'file') {
                this.highlighted.set(next.path);
                return;
            }
            node = next;
            node.expanded = true;
            this.selectedDir.set(node.path);
        }
        if (!node.loaded) await this.refresh(node);
    }

    private async reload(): Promise<void> {
        await this.refresh(this.root);
        const selected = this.find(this.selectedDir());
        if (selected && selected !== this.root) {
            await this.refresh(selected);
            selected.expanded = true;
        }
        this.rebuild();
    }

    private find(path: string): TreeNode | null {
        let node: TreeNode = this.root;
        if (!path) return node;
        for (const segment of path.split('/')) {
            const next: TreeNode | undefined = node.children.find((c) => c.name === segment);
            if (!next) return null;
            node = next;
        }
        return node;
    }

    private rebuild() {
        const rows: Row[] = [];
        const walk = (node: TreeNode, depth: number) => {
            for (const child of node.children) {
                rows.push({ key: child.path, node: child, depth, more: false });
                if (child.type === 'dir' && child.expanded) walk(child, depth + 1);
            }
            if (node.pages < node.totalPages) {
                rows.push({ key: node.path + '#more', node, depth, more: true });
            }
        };
        walk(this.root, 0);
        this.rows.set(rows);
    }

    private async run(action: () => Promise<void>) {
        this.busy.set(true);
        this.error.set('');
        try {
            await action();
        } catch (e) {
            this.error.set(this.describe(e));
        } finally {
            this.busy.set(false);
            this.progress.set(null);
        }
    }

    private describe(e: unknown): string {
        if (e instanceof HttpErrorResponse) {
            switch (e.status) {
                case 0:
                    return 'Server unreachable';
                case 400:
                    return 'Invalid name (Cannot contain any ".","/").';
                case 401:
                    return 'You are not logged in';
                case 404:
                    return 'Couldn\'t find ressource.';
                case 409:
                    return 'Conflict.';
                case 413:
                    return 'File exceeds supported size.';
            }
        }
        return 'Process failed.';
    }
}
