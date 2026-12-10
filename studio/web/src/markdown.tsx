// Rendered Markdown for documents in the workspace (knowledge map, story, outlines).
import React, {useMemo} from 'react';
import {Marked} from 'marked';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// raw HTML inside documents is shown as text, never run
const md = new Marked({gfm: true, breaks: false, renderer: {html: ({text}: {text: string}) => esc(text)}});

export function MarkdownView({text}: {text: string}) {
  const html = useMemo(() => md.parse(text) as string, [text]);
  return <div className="markdown-body" dangerouslySetInnerHTML={{__html: html}} />;
}
