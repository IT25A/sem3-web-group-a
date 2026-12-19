import { Component } from '@angular/core';

@Component({
  selector: 'app-about',
  styleUrls: ['./about.css'],
  template: `
    <article class="about">
      <h1>About draft-space</h1>
      <p>
        “draft-space” is a personal workspace in your browser: You manage your files and folders in one place,
        edit text files directly in the browser, and quickly find recently used files.
      </p>

      <section>
        <h2>What we offer</h2>
        <ul>
          <li>
            <strong>Profile:</strong> Register and link your account to your email adress.
          </li>
          <li>
            <strong>Workspace:</strong> A directory tree containing your folders and files. 
            You can create folders, upload and download files, and delete items. 
            Each user can only access their own workspace.
          </li>
          <li>
            <strong>Editor:</strong> Code highlighting for common languages.
            Save your progress and get a live preview for markdown (.md) files.
          </li>
        </ul>
      </section>

      <section>
        <h2>Behind the scenes</h2>

        <h3>Frontend</h3>
        <ul>
          <li>
            <a href="https://angular.dev" target="_blank" rel="noopener">Angular</a> Using custom Components, 
            the router loads every page on demand (Lazy Loading), and a guard keeps some pages behind the login.
          </li>
          <li>
            <a href="https://codemirror.net" target="_blank" rel="noopener">CodeMirror 6</a> runs the editor.
            The required language packages load if a file requires it.
          </li>
          <li>
            The markdown preview is rendered by <a href="https://marked.js.org" target="_blank" rel="noopener">marked</a>;
            Code highlighting is done by <a href="https://highlightjs.org" target="_blank" rel="noopener">highlight.js</a>.
            Angular sanitizes everything against injection.
          </li>
          <li>Recently opened files are tracked in the localStorage.</li>
        </ul>

        <h3>Backend</h3>
        <ul>
          <li>
            The server runs on C++
            <a href="https://crowcpp.org" target="_blank" rel="noopener">Crow</a>. The server provides the website files 
                and publishes endpoints under  <code>/api</code>.
          </li>
          <li>
            User Data is stored in a MySQL Database (Document Store). 
            Passwords are hashed with <a href="https://libsodium.org" target="_blank" rel="noopener">libsodium</a> (Argon2) 
            and login is managed through a session cookie.
          </li>
          <li>
            Files are located in the servers file system and stored per user. Upload and download
            are done in chunks of 512 KiB: The position is tracked between requests using an offset.
          </li>
          <li>For simplification the server runs a simulated email inbox for account verification.</li>
        </ul>
      </section>
    </article>
  `
})
export class About {}
