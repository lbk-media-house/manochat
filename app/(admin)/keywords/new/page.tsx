'use client';
import { KeywordForm } from '@/components/keyword-form';
import { createKeyword, resolveMedia } from '../actions';

export default function NewKeywordPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Nova palavra-chave</h1>
      <KeywordForm onSubmit={createKeyword} onResolveMedia={resolveMedia} />
    </div>
  );
}
