import { Component, OnInit, inject, input, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { WorkspaceService } from '../../workspace/workspace.service';

interface TreeNode {
    name: string;
    path: string;
    type: 'dir' | 'file';
    size: number;
    expanded: boolean;
    loaded: boolean;
    children: TreeNode[];
}

interface Row {
    node: TreeNode;
    depth: number;
}

@Component({
    selector: 'app-workspace',
    imports: [FormsModule, RouterLink],
    styleUrls: ['./workspace.css'],
    template: `
    <h1>Workspace</h1>#

    <div class="toolbar">
      <span>Source Path: <strong>/{{ selectedDir() }}</strong></span>
      <button (click)="selectRoot()">Go up to root</button>
      <input type="file" multiple (change)="onFiles($event)" [disabled]="busy()">
      <form (ngSubmit)="createFolder()" class="mkdir">
        <input name="folder" [(ngModel)]="newFolder" placeholder="New Folder" [disabled]="busy()">
        <button type="submit" [disabled]="busy()">Create</button>
      </form>
    </div>

    @if (progress(); as p) {
      <p class="progress">
        {{ p.label }}: <progress [value]="p.percent" max="100"></progress> {{ p.percent }} %
      </p>
    }
    @if (error()) {
      <p class="error">{{ error() }}</p>
    }

    <ul class="tree">
      @for (row of rows(); track row.node.path) {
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
    };

    path = input<string>();

    rows = signal<Row[]>([]);
    selectedDir = signal('');
    highlighted = signal<string | null>(null);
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

    //---

    private async refresh(node: TreeNode): Promise<void> {
        const old = new Map(node.children.map((c) => [c.name, c]));
        const entries = await this.ws.list(node.path);

        node.children = entries.map((e) => {
            const prev = old.get(e.name);
            if (prev && prev.type === e.type) {
                prev.size = e.size;
                return prev;
            }
            return {
                name: e.name,
                path: node.path ? `${node.path}/${e.name}` : e.name,
                type: e.type,
                size: e.size,
                expanded: false,
                loaded: false,
                children: [],
            };
        });
        node.loaded = true;

        for (const child of node.children) {
            if (child.type === 'dir' && child.expanded) await this.refresh(child);
        }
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
        const walk = (nodes: TreeNode[], depth: number) => {
            for (const node of nodes) {
                rows.push({ node, depth });
                if (node.type === 'dir' && node.expanded) walk(node.children, depth + 1);
            }
        };
        walk(this.root.children, 0);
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
