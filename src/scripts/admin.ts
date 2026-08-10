// ============================================================
// 博客后台管理脚本（纯前端，通过 GitHub API 操作仓库内容）
// ============================================================
import { marked } from 'marked';
import DOMPurify from 'dompurify';

// ---------- 基础工具 ----------
const GITHUB_API = 'https://api.github.com';

function base64Encode(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}

function base64Decode(b64: string): string {
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

interface GhOptions {
  method?: string;
  token: string;
  body?: unknown;
}

async function gh(path: string, opts: GhOptions): Promise<any> {
  const res = await fetch(`${GITHUB_API}${path}`, {
    method: opts.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${opts.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `GitHub API 错误 (${res.status})`);
  }
  return res.json();
}

// ---------- 简单 YAML frontmatter 解析 / 序列化 ----------
function parseYaml(text: string): Record<string, any> {
  const result: Record<string, any> = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^([\w-]+):\s*(.*)$/);
    if (!m) continue;
    let value: any = m[2].trim();
    if (value.startsWith('[') && value.endsWith(']')) {
      value = value
        .slice(1, -1)
        .split(',')
        .map((s: string) => s.trim().replace(/^['"]|['"]$/g, ''))
        .filter(Boolean);
    } else if (value === 'true') value = true;
    else if (value === 'false') value = false;
    else if (/^-?\d+$/.test(value)) value = parseInt(value, 10);
    else value = value.replace(/^['"]|['"]$/g, '');
    result[m[1]] = value;
  }
  return result;
}

function stringifyYaml(obj: Record<string, any>): string {
  return Object.entries(obj)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => {
      if (Array.isArray(v)) return `${k}: [${v.map((x) => `'${x}'`).join(', ')}]`;
      if (typeof v === 'boolean') return `${k}: ${v}`;
      if (typeof v === 'number') return `${k}: ${v}`;
      return `${k}: '${String(v)}'`;
    })
    .join('\n');
}

interface ParsedDoc {
  frontmatter: Record<string, any>;
  body: string;
  rawFrontmatter: string;
}

function parseDoc(text: string): ParsedDoc {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) {
    return { frontmatter: {}, body: text, rawFrontmatter: '' };
  }
  return {
    frontmatter: parseYaml(m[1]),
    body: m[2],
    rawFrontmatter: m[1],
  };
}

// ---------- 内容类型定义 ----------
interface FieldDef {
  name: string;
  label: string;
  type: 'text' | 'textarea' | 'date' | 'number' | 'checkbox' | 'select' | 'tags';
  options?: string[];
  required?: boolean;
  hint?: string;
}

interface ContentType {
  dir: string;
  label: string;
  singular: string;
  fields: FieldDef[];
}

const CONTENT_TYPES: Record<'blog' | 'projects', ContentType> = {
  blog: {
    dir: 'src/content/blog',
    label: '学习笔记',
    singular: '文章',
    fields: [
      { name: 'title', label: '标题', type: 'text', required: true },
      { name: 'description', label: '描述', type: 'textarea' },
      { name: 'pubDate', label: '发布日期', type: 'date', required: true, hint: '如 2026-08-10' },
      { name: 'tags', label: '标签（逗号分隔）', type: 'tags' },
      { name: 'series', label: '所属专栏', type: 'text', hint: '如 zero-to-hero，留空不归类' },
      { name: 'seriesOrder', label: '专栏内顺序', type: 'number', hint: '数字越小越靠前' },
      { name: 'draft', label: '草稿（不显示在列表）', type: 'checkbox' },
    ],
  },
  projects: {
    dir: 'src/content/projects',
    label: '项目',
    singular: '项目',
    fields: [
      { name: 'title', label: '项目名称', type: 'text', required: true },
      { name: 'description', label: '描述', type: 'textarea' },
      {
        name: 'status',
        label: '状态',
        type: 'select',
        options: ['done', 'active', 'archived'],
      },
      { name: 'tech', label: '技术栈（逗号分隔）', type: 'tags' },
      { name: 'repo', label: 'GitHub 仓库链接', type: 'text' },
      { name: 'demo', label: '在线预览链接', type: 'text' },
      { name: 'order', label: '排序权重', type: 'number', hint: '数字越大越靠前' },
    ],
  },
};

// ---------- 应用状态 ----------
interface Settings {
  token: string;
  repo: string;
  branch: string;
}

function loadSettings(): Settings {
  const defaults: Settings = {
    token: '',
    repo: 'sangelege/sangelege.github.io',
    branch: 'main',
  };
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem('blog-admin') || '{}') };
  } catch {
    return defaults;
  }
}

function saveSettings(s: Settings) {
  localStorage.setItem('blog-admin', JSON.stringify(s));
}

let settings = loadSettings();
let fileTree: string[] = [];
let currentType: 'blog' | 'projects' = 'blog';
let currentSha = ''; // 当前编辑文件的 sha
let savedRaw = ''; // 当前文件的原始内容（用于未保存提示/对比）

const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => Array.from(document.querySelectorAll(sel)) as HTMLElement[];

// ---------- UI 辅助 ----------
function toast(msg: string, isError = false) {
  let el = $('#toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.className = `toast ${isError ? 'toast--error' : ''} show`;
  clearTimeout((el as any)._t);
  (el as any)._t = setTimeout(() => el!.classList.remove('show'), 4000);
}

function escapeHtml(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderMarkdown(md: string): string {
  try {
    return DOMPurify.sanitize(marked.parse(md) as string);
  } catch {
    return escapeHtml(md);
  }
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('zh-CN', { hour12: false });
}

// ---------- GitHub API 封装 ----------
async function fetchTree() {
  const data = await gh(`/repos/${settings.repo}/git/trees/${settings.branch}?recursive=1`, {
    token: settings.token,
  });
  fileTree = (data.tree || [])
    .filter((t: any) => t.type === 'blob' && t.path.endsWith('.md'))
    .map((t: any) => t.path);
}

async function readFile(path: string): Promise<{ content: string; sha: string }> {
  const data = await gh(`/repos/${settings.repo}/contents/${encodePath(path)}?ref=${settings.branch}`, {
    token: settings.token,
  });
  return { content: base64Decode(data.content), sha: data.sha };
}

async function writeFile(path: string, content: string, message: string, sha?: string) {
  await gh(`/repos/${settings.repo}/contents/${encodePath(path)}`, {
    method: 'PUT',
    token: settings.token,
    body: { message, content: base64Encode(content), ...(sha ? { sha } : {}) },
  });
}

async function deleteFile(path: string, message: string, sha: string) {
  await gh(`/repos/${settings.repo}/contents/${encodePath(path)}`, {
    method: 'DELETE',
    token: settings.token,
    body: { message, sha },
  });
}

// ---------- 视图渲染 ----------

// ============ 登录视图 ============
function renderLogin() {
  const app = $('#app')!;
  app.innerHTML = `
    <div class="login-wrap">
      <div class="login-card">
        <h1>🛠️ 博客后台</h1>
        <p class="login-desc">通过 GitHub API 管理博客内容，保存后自动部署。</p>
        <label>GitHub Token（Personal Access Token）</label>
        <input id="login-token" type="password" placeholder="ghp_... 或 github_pat_..." value="${escapeHtml(settings.token)}" />
        <label>仓库（owner/repo）</label>
        <input id="login-repo" type="text" placeholder="user/repo" value="${escapeHtml(settings.repo)}" />
        <button id="login-btn" class="btn btn--primary">连接并进入后台</button>
        <details class="login-help">
          <summary>如何获取 Token？</summary>
          <ol>
            <li>打开 <a href="https://github.com/settings/tokens?type=beta" target="_blank" rel="noopener">GitHub 设置 → Fine-grained tokens</a>，点 <b>Generate new token</b></li>
            <li><b>Repository access</b> 选择 <b>Only select repositories</b>，勾选你的博客仓库</li>
            <li><b>Permissions</b> 中设置：<code>Contents: Read and write</code>、<code>Actions: Read and write</code></li>
            <li>生成后复制 token（只显示一次），粘贴到上方</li>
          </ol>
          <p class="login-warn">⚠️ Token 仅保存在你浏览器的 localStorage 中，不会上传到博客。建议使用最小权限的 fine-grained token。</p>
        </details>
      </div>
    </div>
  `;
  $('#login-btn')!.addEventListener('click', async () => {
    const token = ($('#login-token') as HTMLInputElement).value.trim();
    const repo = ($('#login-repo') as HTMLInputElement).value.trim();
    if (!token || !repo) return toast('请填写 Token 和仓库', true);
    try {
      const info = await gh(`/repos/${repo}`, { token });
      settings = { token, repo, branch: info.default_branch || 'main' };
      saveSettings(settings);
      toast(`已连接到 ${repo}`);
      await initMain();
    } catch (e: any) {
      toast(`连接失败：${e.message}`, true);
    }
  });
}

// ============ 主视图 ============
async function initMain() {
  const app = $('#app')!;
  app.innerHTML = `
    <div class="admin">
      <aside class="sidebar">
        <div class="sidebar-brand">🛠️ 博客后台</div>
        <nav class="sidebar-nav">
          <button data-view="posts" class="active">📝 学习笔记</button>
          <button data-view="projects">🚀 项目</button>
          <button data-view="config">⚙️ 站点配置</button>
          <button data-view="deploy">🚦 部署状态</button>
        </nav>
        <div class="sidebar-foot">
          <div class="repo-info" title="${escapeHtml(settings.repo)}">${escapeHtml(settings.repo)}</div>
          <button id="logout-btn" class="btn btn--ghost">退出登录</button>
        </div>
      </aside>
      <main class="content" id="content"></main>
    </div>
  `;
  $$('.sidebar-nav button').forEach((b) =>
    b.addEventListener('click', () => {
      $$('.sidebar-nav button').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      switchView(b.dataset.view!);
    })
  );
  $('#logout-btn')!.addEventListener('click', () => {
    localStorage.removeItem('blog-admin');
    settings = { token: '', repo: 'sangelege/sangelege.github.io', branch: 'main' };
    renderLogin();
  });
  try {
    toast('正在加载仓库文件列表…');
    await fetchTree();
    await switchView('posts');
  } catch (e: any) {
    toast(`加载失败：${e.message}`, true);
  }
}

async function switchView(view: string) {
  const content = $('#content')!;
  if (view === 'posts') {
    currentType = 'blog';
    content.innerHTML = renderListLoading();
    try {
      await fetchTree();
      content.innerHTML = renderList('blog');
      bindListEvents('blog');
    } catch (e: any) {
      content.innerHTML = `<div class="empty">加载失败：${escapeHtml(e.message)}</div>`;
    }
  } else if (view === 'projects') {
    currentType = 'projects';
    content.innerHTML = renderListLoading();
    try {
      await fetchTree();
      content.innerHTML = renderList('projects');
      bindListEvents('projects');
    } catch (e: any) {
      content.innerHTML = `<div class="empty">加载失败：${escapeHtml(e.message)}</div>`;
    }
  } else if (view === 'config') {
    renderConfig();
  } else if (view === 'deploy') {
    renderDeploy();
  }
}

// ============ 列表视图 ============
function renderListLoading() {
  return `<div class="empty">加载中…</div>`;
}

function renderList(type: 'blog' | 'projects') {
  const ct = CONTENT_TYPES[type];
  const prefix = ct.dir + '/';
  const files = fileTree.filter((p) => p.startsWith(prefix) && p.endsWith('.md'));
  const groups = new Map<string, string[]>();
  for (const f of files) {
    const rel = f.slice(prefix.length);
    const idx = rel.lastIndexOf('/');
    const dir = idx === -1 ? '' : rel.slice(0, idx);
    const name = idx === -1 ? rel : rel.slice(idx + 1);
    if (!groups.has(dir)) groups.set(dir, []);
    groups.get(dir)!.push(name);
  }
  let html = `
    <div class="view-head">
      <h2>${ct.label}</h2>
      <button class="btn btn--primary" id="new-btn">＋ 新建${ct.singular}</button>
    </div>
  `;
  if (groups.size === 0) {
    html += `<div class="empty">还没有${ct.label}。点击右上角「新建」开始吧。</div>`;
  } else {
    for (const [dir, names] of [...groups.entries()].sort()) {
      const dirLabel = dir ? `${ct.dir}/${dir}/` : `${ct.dir}/`;
      html += `<h3 class="dir-title">📁 ${escapeHtml(dirLabel)}</h3><ul class="file-list">`;
      for (const name of names.sort()) {
        const path = `${prefix}${dir ? dir + '/' : ''}${name}`;
        html += `<li class="file-item" data-path="${escapeHtml(path)}">
          <span class="file-name">📄 ${escapeHtml(name)}</span>
          <span class="file-actions">
            <button class="btn btn--small btn--ghost act-edit">编辑</button>
            <button class="btn btn--small btn--danger act-delete">删除</button>
          </span>
        </li>`;
      }
      html += `</ul>`;
    }
  }
  return html;
}

function bindListEvents(type: 'blog' | 'projects') {
  $('#new-btn')?.addEventListener('click', () => openNew(type));
  $$('.act-edit').forEach((b) =>
    b.addEventListener('click', async () => {
      const path = (b.closest('.file-item') as HTMLElement).dataset.path!;
      openEditor(type, path);
    })
  );
  $$('.act-delete').forEach((b) =>
    b.addEventListener('click', async () => {
      const path = (b.closest('.file-item') as HTMLElement).dataset.path!;
      if (!confirm(`确定删除 ${path} 吗？此操作不可撤销。`)) return;
      try {
        const { sha } = await readFile(path);
        await deleteFile(path, `删除内容：${path}`, sha);
        toast('已删除');
        await switchView(type);
      } catch (e: any) {
        toast(`删除失败：${e.message}`, true);
      }
    })
  );
}

// ============ 编辑器 ============
function buildFormHtml(ct: ContentType, fm: Record<string, any>): string {
  return ct.fields
    .map((f) => {
      const v = fm[f.name];
      let input = '';
      if (f.type === 'textarea') {
        input = `<textarea id="fm-${f.name}" rows="3">${escapeHtml(String(v ?? ''))}</textarea>`;
      } else if (f.type === 'checkbox') {
        input = `<input id="fm-${f.name}" type="checkbox" ${v ? 'checked' : ''} />`;
      } else if (f.type === 'select') {
        input = `<select id="fm-${f.name}">${f.options!.map((o) => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
      } else if (f.type === 'tags') {
        input = `<input id="fm-${f.name}" type="text" value="${escapeHtml(Array.isArray(v) ? v.join(', ') : String(v ?? ''))}" />`;
      } else {
        input = `<input id="fm-${f.name}" type="${f.type}" value="${escapeHtml(String(v ?? ''))}" />`;
      }
      const required = f.required ? ' <span class="req">*</span>' : '';
      const hint = f.hint ? `<div class="field-hint">${f.hint}</div>` : '';
      return `<div class="field"><label>${f.label}${required}</label>${input}${hint}</div>`;
    })
    .join('');
}

function readForm(ct: ContentType): Record<string, any> {
  const fm: Record<string, any> = {};
  for (const f of ct.fields) {
    const input = $(`#fm-${f.name}`) as HTMLInputElement;
    if (!input) continue;
    if (f.type === 'checkbox') fm[f.name] = input.checked;
    else if (f.type === 'tags') {
      fm[f.name] = input.value
        .split(/[,，]/)
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (f.type === 'number') {
      fm[f.name] = input.value === '' ? undefined : Number(input.value);
    } else if (f.type === 'date') {
      fm[f.name] = input.value || undefined;
    } else {
      fm[f.name] = input.value.trim() || undefined;
    }
  }
  return fm;
}

function composeDoc(fm: Record<string, any>, body: string): string {
  const yaml = stringifyYaml(fm);
  return `---\n${yaml}\n---\n\n${body}`;
}

function openNew(type: 'blog' | 'projects') {
  const ct = CONTENT_TYPES[type];
  // 目录选项：类型根目录 + 已有的子目录
  const prefix = ct.dir + '/';
  const dirs = new Set<string>();
  for (const p of fileTree) {
    if (p.startsWith(prefix) && p.endsWith('.md')) {
      const rel = p.slice(prefix.length);
      const idx = rel.lastIndexOf('/');
      if (idx !== -1) dirs.add(rel.slice(0, idx));
    }
  }
  const defaultFm: Record<string, any> =
    type === 'blog'
      ? { pubDate: new Date().toISOString().slice(0, 10), tags: [], draft: false }
      : { status: 'done', tech: [], order: 0 };
  const dirOptions = ['', ...[...dirs].sort()];
  renderEditor({
    ct,
    pathPrefix: prefix,
    dirs: dirOptions,
    isNew: true,
    slug: '',
    fm: defaultFm,
    body: '',
  });
}

function openEditor(type: 'blog' | 'projects', path: string) {
  const ct = CONTENT_TYPES[type];
  const prefix = ct.dir + '/';
  const rel = path.slice(prefix.length);
  const idx = rel.lastIndexOf('/');
  const dir = idx === -1 ? '' : rel.slice(0, idx);
  const slug = idx === -1 ? rel : rel.slice(idx + 1);
  const dirs = [dir];
  renderEditor({
    ct,
    pathPrefix: prefix,
    dirs,
    isNew: false,
    slug: slug.replace(/\.md$/, ''),
    fm: {},
    body: '',
    loading: true,
    originalPath: path,
  });
  readFile(path)
    .then(({ content, sha }) => {
      const doc = parseDoc(content);
      currentSha = sha;
      savedRaw = content;
      const editor = $('#editor-form') as HTMLFormElement | null;
      if (editor) editor.dataset.loaded = '1';
      fillEditorForm(ct, doc.frontmatter, doc.body, false, slug.replace(/\.md$/, ''));
    })
    .catch((e: any) => {
      toast(`读取失败：${e.message}`, true);
    });
}

interface EditorArgs {
  ct: ContentType;
  pathPrefix: string;
  dirs: string[];
  isNew: boolean;
  slug: string;
  fm: Record<string, any>;
  body: string;
  loading?: boolean;
  originalPath?: string;
}

function renderEditor(args: EditorArgs) {
  const { ct, pathPrefix, dirs, isNew, slug, fm, body, loading, originalPath } = args;
  const content = $('#content')!;
  const dirOptions = dirs.map((d) => `<option ${d === '' ? '' : ''}>${escapeHtml(d || pathPrefix)}</option>`).join('');
  content.innerHTML = `
    <form id="editor-form" data-loaded="${loading ? '0' : '1'}" data-isnew="${isNew ? '1' : '0'}" data-type="${ct.dir}" data-path="${escapeHtml(originalPath || '')}">
      <div class="view-head">
        <h2>${isNew ? '新建' : '编辑'}${ct.singular}</h2>
        <div class="editor-actions">
          <button type="button" class="btn btn--ghost" id="back-btn">← 返回列表</button>
          <button type="submit" class="btn btn--primary" id="save-btn">💾 保存并部署</button>
        </div>
      </div>
      <div class="editor-grid">
        <div class="editor-meta">
          <div class="field">
            <label>位置 ${isNew ? '（选择目录）' : ''}</label>
            ${isNew
              ? `<select id="ed-dir">${dirOptions}</select>`
              : `<input type="text" value="${escapeHtml((originalPath || '').replace(/\.md$/, ''))}" disabled />`}
          </div>
          <div class="field">
            <label>文件名（slug，小写英文/数字/连字符）<span class="req">*</span></label>
            <input id="ed-slug" type="text" value="${escapeHtml(slug)}" placeholder="my-first-post" ${isNew ? '' : 'disabled'} />
          </div>
          ${buildFormHtml(ct, fm)}
        </div>
        <div class="editor-body">
          <div class="tabs">
            <button type="button" class="tab active" data-tab="write">✏️ 编辑</button>
            <button type="button" class="tab" data-tab="preview">👁️ 预览</button>
          </div>
          <textarea id="ed-body" rows="28" placeholder="# 在这里写正文（支持 Markdown）…">${escapeHtml(body)}</textarea>
          <div id="ed-preview" class="preview prose" hidden></div>
        </div>
      </div>
    </form>
  `;
  $('#back-btn')!.addEventListener('click', () => switchView(ct.dir === CONTENT_TYPES.blog.dir ? 'posts' : 'projects'));
  $$('.tab').forEach((t) =>
    t.addEventListener('click', () => {
      $$('.tab').forEach((x) => x.classList.remove('active'));
      t.classList.add('active');
      const isWrite = t.dataset.tab === 'write';
      $('#ed-body')!.hidden = !isWrite;
      $('#ed-preview')!.hidden = isWrite;
      if (!isWrite) updatePreview();
    })
  );
  $('#ed-body')!.addEventListener('input', () => {
    if (!$('#ed-preview')!.hidden) updatePreview();
  });
  $('#editor-form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    saveEditor();
  });
  if (loading) {
    const bodyEl = $('#ed-body') as HTMLTextAreaElement;
    bodyEl.placeholder = '正在加载内容…';
    bodyEl.disabled = true;
  }
}

function fillEditorForm(ct: ContentType, fm: Record<string, any>, body: string, isNew: boolean, slug: string) {
  for (const f of ct.fields) {
    const input = $(`#fm-${f.name}`) as HTMLInputElement;
    if (!input) continue;
    const v = fm[f.name];
    if (f.type === 'checkbox') input.checked = !!v;
    else if (f.type === 'tags') input.value = Array.isArray(v) ? v.join(', ') : String(v ?? '');
    else if (f.type === 'select') input.value = String(v ?? f.options?.[0] ?? '');
    else if (v !== undefined) input.value = String(v);
  }
  const bodyEl = $('#ed-body') as HTMLTextAreaElement;
  bodyEl.value = body;
  bodyEl.disabled = false;
  bodyEl.placeholder = '# 在这里写正文（支持 Markdown）…';
  const slugEl = $('#ed-slug') as HTMLInputElement;
  if (slugEl && !isNew) slugEl.value = slug;
}

function updatePreview() {
  const ct = CONTENT_TYPES[currentType];
  const fm = readForm(ct);
  const body = ($('#ed-body') as HTMLTextAreaElement).value;
  const html = `
    <h1>${escapeHtml(String(fm.title || '(未命名)'))}</h1>
    ${fm.description ? `<p class="preview-desc">${escapeHtml(String(fm.description))}</p>` : ''}
    <hr />
    ${renderMarkdown(body)}
  `;
  $('#ed-preview')!.innerHTML = html;
}

async function saveEditor() {
  const form = $('#editor-form') as HTMLFormElement;
  const ctDir = form.dataset.type!;
  const type = ctDir === CONTENT_TYPES.blog.dir ? 'blog' : 'projects';
  const ct = CONTENT_TYPES[type];
  const isNew = form.dataset.isnew === '1';
  const originalPath = form.dataset.path || '';
  const slug = (($('#ed-slug') as HTMLInputElement)?.value || '').trim().replace(/\.md$/, '');
  if (!slug) return toast('请填写文件名（slug）', true);

  const fm = readForm(ct);
  if (!fm.title) return toast('请填写标题', true);
  if (type === 'blog' && !fm.pubDate) return toast('请填写发布日期', true);

  let dir = '';
  if (isNew) {
    const sel = $('#ed-dir') as HTMLSelectElement;
    const raw = sel.value;
    dir = raw === ct.dir || raw === ct.dir + '/' ? '' : raw.replace(ct.dir + '/', '').replace(/\/$/, '');
  } else {
    dir = originalPath.slice(ct.dir.length + 1).replace(/\/[^/]+$/, '');
  }
  const path = `${ct.dir}${dir ? '/' + dir : ''}/${slug}.md`;
  const body = ($('#ed-body') as HTMLTextAreaElement).value;
  const content = composeDoc(fm, body);

  // 未修改时不重复提交
  if (!isNew && content === savedRaw) {
    toast('内容没有变化，未提交');
    return;
  }

  const msg = isNew ? `发布${ct.singular}：${fm.title}` : `更新${ct.singular}：${fm.title}`;
  try {
    const btn = $('#save-btn') as HTMLButtonElement;
    btn.disabled = true;
    btn.textContent = '保存中…';
    await writeFile(path, content, msg, isNew ? undefined : currentSha);
    savedRaw = content;
    currentSha = '';
    toast(`已保存：${path}。GitHub Actions 将自动部署。`);
    btn.disabled = false;
    btn.textContent = '💾 保存并部署';
  } catch (e: any) {
    toast(`保存失败：${e.message}`, true);
    const btn = $('#save-btn') as HTMLButtonElement;
    btn.disabled = false;
    btn.textContent = '💾 保存并部署';
  }
}

// ============ 站点配置 ============
function renderConfig() {
  const content = $('#content')!;
  content.innerHTML = `
    <div class="view-head">
      <h2>⚙️ 站点配置</h2>
      <button class="btn btn--primary" id="cfg-save">💾 保存配置</button>
    </div>
    <p class="page-desc">编辑 <code>src/site.config.ts</code>（站点名、作者、简介、社交链接等）。保存后自动部署。</p>
    <div class="empty">加载中…</div>
  `;
  readFile('src/site.config.ts')
    .then(({ content: cfg, sha }) => {
      currentSha = sha;
      savedRaw = cfg;
      const c = $('#content')!;
      const desc = c.querySelector('.page-desc')!;
      c.innerHTML = `
        <div class="view-head">
          <h2>⚙️ 站点配置</h2>
          <button class="btn btn--primary" id="cfg-save">💾 保存配置</button>
        </div>
        <p class="page-desc">编辑 <code>src/site.config.ts</code>（站点名、作者、简介、社交链接等）。保存后自动部署。</p>
        <textarea id="cfg-body" rows="30" class="code-editor"></textarea>
      `;
      ($('#cfg-body') as HTMLTextAreaElement).value = cfg;
      $('#cfg-save')!.addEventListener('click', async () => {
        const val = ($('#cfg-body') as HTMLTextAreaElement).value;
        if (val === savedRaw) return toast('配置没有变化');
        try {
          await writeFile('src/site.config.ts', val, '更新站点配置', currentSha);
          savedRaw = val;
          toast('配置已保存，正在部署…');
        } catch (e: any) {
          toast(`保存失败：${e.message}`, true);
        }
      });
      void desc;
    })
    .catch((e: any) => {
      const c = $('#content')!;
      c.innerHTML = `<div class="empty">加载失败：${escapeHtml(e.message)}</div>`;
    });
}

// ============ 部署状态 ============
function renderDeploy() {
  const content = $('#content')!;
  content.innerHTML = `
    <div class="view-head">
      <h2>🚦 部署状态</h2>
      <div>
        <button class="btn btn--ghost" id="deploy-refresh">🔄 刷新</button>
        <button class="btn btn--primary" id="deploy-trigger">▶️ 手动触发部署</button>
      </div>
    </div>
    <p class="page-desc">最近几次 GitHub Actions 构建记录。保存内容后通常 30~60 秒完成部署。</p>
    <div id="deploy-list" class="empty">加载中…</div>
  `;
  const load = async () => {
    const list = $('#deploy-list')!;
    try {
      const data = await gh(`/repos/${settings.repo}/actions/runs?per_page=6`, { token: settings.token });
      const runs = data.workflow_runs || [];
      if (runs.length === 0) {
        list.className = 'empty';
        list.innerHTML = '暂无构建记录';
        return;
      }
      list.className = 'run-list';
      list.innerHTML = runs
        .map((r: any) => {
          const icon = r.status === 'completed' ? (r.conclusion === 'success' ? '✅' : '❌') : '⏳';
          const statusText =
            r.status === 'completed' ? `已完成（${r.conclusion}）` : r.status;
          return `<div class="run-item">
            <div class="run-icon">${icon}</div>
            <div class="run-info">
              <div class="run-name">${escapeHtml(r.name || '')} ${escapeHtml(r.head_branch ? `(${r.head_branch})` : '')}</div>
              <div class="run-meta">${escapeHtml(r.display_title || '')}</div>
            </div>
            <div class="run-status ${r.status === 'completed' ? '' : 'run-status--active'}">${escapeHtml(statusText)}</div>
            <div class="run-time">${fmtDate(r.created_at)}</div>
          </div>`;
        })
        .join('');
    } catch (e: any) {
      list.className = 'empty';
      list.innerHTML = `加载失败：${escapeHtml(e.message)}`;
    }
  };
  $('#deploy-refresh')!.addEventListener('click', load);
  $('#deploy-trigger')!.addEventListener('click', async () => {
    if (!confirm('手动触发一次部署（重新构建当前 main 分支）？')) return;
    try {
      await gh(`/repos/${settings.repo}/actions/workflows/deploy.yml/dispatches`, {
        method: 'POST',
        token: settings.token,
        body: { ref: settings.branch },
      });
      toast('已触发部署，稍候刷新查看');
      setTimeout(load, 3000);
    } catch (e: any) {
      toast(`触发失败：${e.message}`, true);
    }
  });
  load();
}

// ============ 启动 ============
function boot() {
  renderLogin();
  if (settings.token && settings.repo) {
    // 已保存 token，自动尝试连接
    const btn = $('#login-btn') as HTMLButtonElement;
    btn.disabled = true;
    btn.textContent = '连接中…';
    gh(`/repos/${settings.repo}`, { token: settings.token })
      .then((info) => {
        settings.branch = info.default_branch || 'main';
        saveSettings(settings);
        initMain();
      })
      .catch(() => {
        btn.disabled = false;
        btn.textContent = '连接并进入后台';
        toast('自动连接失败，请检查 Token 是否有效', true);
      });
  }
}

document.addEventListener('DOMContentLoaded', boot);
