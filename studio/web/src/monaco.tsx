// Monaco (the VS Code editor), loaded from our own bundle — no CDN.
import React, {useEffect, useRef} from 'react';
import * as monaco from 'monaco-editor';
import {loader, DiffEditor, Editor} from '@monaco-editor/react';
import editorWorker from 'monaco-editor/editor/editor.worker?worker';
import jsonWorker from 'monaco-editor/language/json/json.worker?worker';

(self as any).MonacoEnvironment = {
  getWorker: (_: string, label: string) => (label === 'json' ? new jsonWorker() : new editorWorker()),
};
loader.config({monaco});

// TOML: a small Monarch grammar (keys, tables, strings, numbers, comments, 【section】 markers in prompts)
monaco.languages.register({id: 'toml'});
monaco.languages.setMonarchTokensProvider('toml', {
  tokenizer: {
    root: [
      [/^\s*\[\[[^\]]*\]\]/, 'type'],
      [/^\s*\[[^\]]*\]/, 'type'],
      [/#.*$/, 'comment'],
      [/"""/, {token: 'string', next: '@mstring'}],
      [/"([^"\\]|\\.)*"/, 'string'],
      [/'[^']*'/, 'string'],
      [/^\s*[A-Za-z0-9_\-."]+(?=\s*=)/, 'key'],
      [/\b(true|false)\b/, 'keyword'],
      [/-?\d+(\.\d+)?/, 'number'],
    ],
    mstring: [
      [/【[^】]*】/, 'keyword'],
      [/"""/, {token: 'string', next: '@pop'}],
      [/./, 'string'],
    ],
  },
});
monaco.editor.defineTheme('studio-dark', {base: 'vs-dark', inherit: true, rules: [{token: 'key', foreground: '9CDCFE'}, {token: 'type', foreground: '4EC9B0'}], colors: {}});
monaco.editor.defineTheme('studio-light', {base: 'vs', inherit: true, rules: [{token: 'key', foreground: '0451A5'}, {token: 'type', foreground: '267F99'}], colors: {}});

export const langOf = (path: string) =>
  path.endsWith('.toml') ? 'toml' : path.endsWith('.md') ? 'markdown' : path.endsWith('.json') ? 'json' : 'plaintext';

/** Code editor. onSave fires on Ctrl/Cmd+S. */
/** prose: write text, not code — the same font as the page (and the preview), a bit larger, no line numbers. */
export const CodeEditor: React.FC<{value: string; language: string; onChange: (v: string) => void; onSave?: () => void; readOnly?: boolean; prose?: boolean}> = ({
  value, language, onChange, onSave, readOnly, prose,
}) => {
  const saveRef = useRef(onSave);
  saveRef.current = onSave;
  const theme = document.documentElement.dataset.theme === 'light' ? 'studio-light' : 'studio-dark';
  useEffect(() => {
    monaco.editor.setTheme(theme);
  }, [theme]);
  return (
    <Editor
      value={value}
      language={language}
      theme={theme}
      onChange={(v) => onChange(v ?? '')}
      onMount={(ed) => ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => saveRef.current?.())}
      options={{
        readOnly, minimap: {enabled: false}, wordWrap: 'on', unicodeHighlight: {ambiguousCharacters: false, invisibleCharacters: false, nonBasicASCII: false}, fontSize: 13, lineNumbersMinChars: 3, scrollBeyondLastLine: false,
        renderWhitespace: 'none', tabSize: 2, automaticLayout: true, fontFamily: 'Consolas, "Courier New", monospace, "Microsoft YaHei"',
        ...(prose ? {fontFamily: getComputedStyle(document.body).fontFamily, fontSize: 14, lineHeight: 25, lineNumbers: 'off' as const,
          padding: {top: 16, bottom: 16}, glyphMargin: false, folding: false, lineDecorationsWidth: 16, renderLineHighlight: 'none' as const} : {}),
      }}
    />
  );
};

/** Side-by-side diff (read-only). */
export const DiffView: React.FC<{left: string; right: string; language: string}> = ({left, right, language}) => {
  const theme = document.documentElement.dataset.theme === 'light' ? 'studio-light' : 'studio-dark';
  return (
    <DiffEditor original={left} modified={right} language={language} theme={theme}
      options={{readOnly: true, originalEditable: false, minimap: {enabled: false}, unicodeHighlight: {ambiguousCharacters: false, invisibleCharacters: false, nonBasicASCII: false}, wordWrap: 'on', fontSize: 13, automaticLayout: true,
        renderSideBySide: true, scrollBeyondLastLine: false, fontFamily: 'Consolas, "Courier New", monospace, "Microsoft YaHei"'}} />
  );
};
