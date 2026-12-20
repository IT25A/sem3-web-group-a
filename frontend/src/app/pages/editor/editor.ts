import {
    AfterViewInit,
    Component,
    ElementRef,
    HostListener,
    OnDestroy,
    ViewEncapsulation,
    computed,
    inject,
    input,
    signal,
    viewChild,
} from '@angular/core';

import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { EditorView, basicSetup } from 'codemirror';
import { keymap } from '@codemirror/view';
import { Extension } from '@codemirror/state';
import { LanguageDescription } from '@codemirror/language';
import { markdown } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { renderMarkdown } from '../../shared/markdown';
import { RecentFilesService } from '../../workspace/recent-files.service';
import { FileTooLargeError, NotTextFileError, WorkspaceService } from '../../workspace/workspace.service';
import { HasUnsavedChanges } from './unsaved-changes.guard';

@Component({
    selector: 'app-editor',
    imports: [RouterLink],
    styleUrls: ['./editor.css'],
    encapsulation: ViewEncapsulation.None,
    template: `
    <section class="editor-page">
      <div class="bar">
        <a routerLink="/workspace" [queryParams]="{ path: path() }">← Workspace</a>
        <strong>{{ fileName() }}</strong>
        <span class="status">{{ statusText() }}</span>
        <button (click)="save()" [disabled]="!canSave()">Safe</button>
      </div>

      @if (loadError()) {
        <p class="error">{{ loadError() }}</p>
      }
      @if (saveError()) {
        <p class="error">{{ saveError() }}</p>
      }

      <div class="panes" [class.with-preview]="isMarkdown()" [class.hidden]="!!loadError()">
        <div class="editor" #editorHost></div>
        @if (isMarkdown()) {
          <div class="preview" [innerHTML]="html()"></div>
        }
      </div>
    </section>
  `
})
export class Editor implements AfterViewInit, OnDestroy, HasUnsavedChanges {
    private ws = inject(WorkspaceService);
    private recent = inject(RecentFilesService);
    private host = viewChild.required<ElementRef<HTMLDivElement>>('editorHost');
    private view?: EditorView;

    path = input<string>();

    protected loading = signal(true);
    protected loadError = signal('');
    protected saveError = signal('');
    protected dirty = signal(false);
    protected saving = signal(false);

    protected source = signal('');

    protected fileName = computed(() => (this.path() ?? '').split('/').pop() ?? '');
    protected isMarkdown = computed(() => /\.(md|markdown)$/i.test(this.path() ?? ''));
    protected html = computed(() => (this.isMarkdown() ? renderMarkdown(this.source()) : ''));
    protected canSave = computed(() => this.dirty() && !this.saving() && !this.loading() && !this.loadError());
    protected statusText = computed(() => {
        if (this.loading()) return this.loadError() ? '' : 'Loading...';
        if (this.saving()) return 'Saving ...';
        return this.dirty() ? 'Unsaved changes' : 'Up to date';
    });

    ngAfterViewInit(): void {
        void this.open();
    }

    ngOnDestroy(): void {
        this.view?.destroy();
    }

    hasUnsavedChanges(): boolean {
        return this.dirty();
    }

    @HostListener('window:beforeunload', ['$event'])
    onBeforeUnload(event: BeforeUnloadEvent): void {
        if (this.dirty()) event.preventDefault();
    }

    async save(): Promise<void> {
        const path = this.path();
        if (!this.view || !path || !this.canSave()) return;

        const text = this.view.state.doc.toString();
        this.saving.set(true);
        this.saveError.set('');
        try {
            await this.ws.saveText(path, text);
            if (this.view.state.doc.toString() === text) this.dirty.set(false);
        } catch (e) {
            this.saveError.set(this.describe(e));
        } finally {
            this.saving.set(false);
        }
    }

    private async open(): Promise<void> {
        const path = this.path();
        if (!path) {
            this.fail('No file selected.');
            return;
        }

        try {
            const { text, size } = await this.ws.readText(path);
            const language = await this.languageFor(this.fileName());

            this.source.set(text);
            this.view = new EditorView({
                parent: this.host().nativeElement,
                doc: text,
                extensions: [
                    keymap.of([
                        {
                            key: 'Mod-s',
                            preventDefault: true,
                            run: () => {
                                void this.save();
                                return true;
                            },
                        },
                    ]),
                    basicSetup,
                    language,
                    EditorView.lineWrapping,
                    EditorView.updateListener.of((update) => {
                        if (!update.docChanged) return;
                        this.dirty.set(true);
                        if (this.isMarkdown()) this.source.set(update.state.doc.toString());
                    }),
                ],
            });

            this.recent.record({ path, name: this.fileName(), size });
            this.loading.set(false);
        } catch (e) {
            this.fail(this.describe(e));
        }
    }

    private async languageFor(fileName: string): Promise<Extension> {
        if (/\.(md|markdown)$/i.test(fileName)) {
            return markdown({ codeLanguages: languages });
        }
        const description = LanguageDescription.matchFilename(languages, fileName);
        if (!description) return [];
        try {
            return await description.load();
        } catch {
            return [];
        }
    }

    private fail(message: string): void {
        this.loadError.set(message);
    }

    private describe(e: unknown): string {
        if (e instanceof FileTooLargeError) return 'Files bigger then 1 MiB are currently not supported.';
        if (e instanceof NotTextFileError) return 'This file type is not supported.';
        if (e instanceof HttpErrorResponse) {
            if (e.status === 404) return 'File Not Found';
            if (e.status === 401) return 'You\'re not logged in.';
            if (e.status === 0) return 'Server unreachable';
        }
        return 'Process failed.';
    }
}
