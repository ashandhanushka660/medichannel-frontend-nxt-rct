"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";

type Notice = {
  id: string;
  title: string;
  body: string;
  published: boolean;
  publishedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};
type Page = {
  content: Notice[];
  page: number;
  totalPages: number;
  first: boolean;
  last: boolean;
};
type NoticeForm = { title: string; body: string; published: boolean };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parsePage(value: unknown): Page {
  if (
    !isRecord(value) ||
    !Array.isArray(value.content) ||
    typeof value.page !== "number" ||
    typeof value.totalPages !== "number" ||
    typeof value.first !== "boolean" ||
    typeof value.last !== "boolean"
  ) {
    throw new Error("The backend returned invalid notice data.");
  }
  const content = value.content.map((item): Notice => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      typeof item.title !== "string" ||
      typeof item.body !== "string" ||
      typeof item.published !== "boolean"
    ) {
      throw new Error("The backend returned an incomplete notice.");
    }
    return {
      id: item.id,
      title: item.title,
      body: item.body,
      published: item.published,
      publishedAt: typeof item.publishedAt === "string" ? item.publishedAt : null,
      createdAt: typeof item.createdAt === "string" ? item.createdAt : null,
      updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : null,
    };
  });
  return {
    content,
    page: value.page,
    totalPages: value.totalPages,
    first: value.first,
    last: value.last,
  };
}

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-LK", {
    timeZone: "Asia/Colombo",
    dateStyle: "medium",
  }).format(date);
}

export default function ManagerNotices() {
  const [statusFilter, setStatusFilter] = useState("");
  const [result, setResult] = useState<Page | null>(null);
  const [page, setPage] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const [form, setForm] = useState<NoticeForm>({ title: "", body: "", published: false });
  const [editingId, setEditingId] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Notice | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [actingId, setActingId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const fetchPage = useCallback(async (pageNumber: number, status: string) => {
    const query = new URLSearchParams({ page: String(pageNumber), size: "25" });
    if (status) query.set("published", status);
    return parsePage(await apiRequest<unknown>(`notices/manage?${query}`));
  }, []);

  useEffect(() => {
    let active = true;
    fetchPage(page, statusFilter)
      .then((nextPage) => {
        if (active) {
          setResult(nextPage);
          setError("");
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setResult(null);
          setError(cause instanceof Error ? cause.message : "Unable to load notices.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchPage, page, refreshKey, statusFilter]);

  function editNotice(notice: Notice) {
    setEditingId(notice.id);
    setForm({ title: notice.title, body: notice.body, published: notice.published });
    setMessage("");
    setError("");
  }

  async function saveNotice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setSaving(true);
    try {
      await apiRequest<unknown>(
        editingId ? `notices/${encodeURIComponent(editingId)}` : "notices",
        {
          method: editingId ? "PUT" : "POST",
          body: JSON.stringify({
            title: form.title.trim(),
            body: form.body.trim(),
            published: form.published,
          }),
        }
      );
      setMessage(editingId ? "Notice updated." : "Notice created.");
      setEditingId("");
      setForm({ title: "", body: "", published: false });
      setPage(0);
      setLoading(true);
      setRefreshKey((current) => current + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save this notice.");
    } finally {
      setSaving(false);
    }
  }

  async function setPublished(notice: Notice, published: boolean) {
    setActingId(notice.id);
    setError("");
    setMessage("");
    try {
      await apiRequest<unknown>(
        `notices/${encodeURIComponent(notice.id)}/${published ? "publish" : "withdraw"}`,
        { method: "PATCH" }
      );
      setMessage(published ? "Notice published." : "Notice withdrawn.");
      setLoading(true);
      setRefreshKey((current) => current + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update notice status.");
    } finally {
      setActingId("");
    }
  }

  async function deleteNotice() {
    if (!deleteTarget) return;
    setActingId(deleteTarget.id);
    setError("");
    setMessage("");
    try {
      await apiRequest<void>(`notices/${encodeURIComponent(deleteTarget.id)}`, {
        method: "DELETE",
      });
      setDeleteTarget(null);
      setMessage("Notice deleted.");
      setLoading(true);
      setRefreshKey((current) => current + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to delete this notice.");
    } finally {
      setActingId("");
    }
  }

  return (
    <div className="space-y-6">
      {deleteTarget && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-labelledby="delete-notice-title">
          <div className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
            <h2 id="delete-notice-title" className="text-xl font-bold">Delete notice?</h2>
            <p className="text-sm text-slate-600">“{deleteTarget.title}” will be removed from the notice board.</p>
            <div className="flex justify-end gap-3">
              <button type="button" className="secondary-button" disabled={actingId === deleteTarget.id} onClick={() => setDeleteTarget(null)}>Keep notice</button>
              <button type="button" className="primary-button" disabled={actingId === deleteTarget.id} onClick={() => void deleteNotice()}>{actingId === deleteTarget.id ? "Deleting…" : "Delete notice"}</button>
            </div>
          </div>
        </div>
      )}

      <section className="card">
        <h2 className="text-lg font-bold">{editingId ? "Edit notice" : "Create notice"}</h2>
        <p className="mt-1 text-sm text-slate-500">Published notices appear on the public hospital notice board.</p>
        <form className="mt-5 grid gap-4" onSubmit={saveNotice}>
          <label className="text-sm font-medium">Title
            <input className="field" maxLength={150} required value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} />
          </label>
          <label className="text-sm font-medium">Notice details
            <textarea className="field min-h-32" maxLength={4000} required value={form.body} onChange={(event) => setForm((current) => ({ ...current, body: event.target.value }))} />
          </label>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={form.published} onChange={(event) => setForm((current) => ({ ...current, published: event.target.checked }))} />
            Publish immediately
          </label>
          {error && <p className="text-sm text-red-800" role="alert">{error}</p>}
          {message && <p className="text-sm text-green-800" role="status">{message}</p>}
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="primary-button" disabled={saving}>{saving ? "Saving…" : editingId ? "Save notice" : "Create notice"}</button>
            {editingId && <button type="button" className="secondary-button" onClick={() => { setEditingId(""); setForm({ title: "", body: "", published: false }); }}>Cancel editing</button>}
          </div>
        </form>
      </section>

      <section className="card">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Notice management</h2>
            <p className="mt-1 text-sm text-slate-500">Manage drafts and published announcements.</p>
          </div>
          <div className="flex items-end gap-3">
            <label className="text-sm font-medium">Status
              <select className="field" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(0); setLoading(true); }}>
                <option value="">All</option>
                <option value="true">Published</option>
                <option value="false">Drafts</option>
              </select>
            </label>
            <button type="button" className="secondary-button" disabled={loading} onClick={() => { setLoading(true); setRefreshKey((current) => current + 1); }}>Refresh</button>
          </div>
        </div>
        {loading && <p role="status" className="text-sm text-slate-500">Loading notices…</p>}
        {!loading && result && (
          <>
            <div className="space-y-3">
              {result.content.map((notice) => (
                <article className="rounded-xl border border-slate-200 p-4" key={notice.id}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-semibold">{notice.title}</h3>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{notice.body}</p>
                      <p className="mt-2 text-xs text-slate-500">Status: {notice.published ? "Published" : "Draft"} · Created {formatDate(notice.createdAt)}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className="secondary-button" onClick={() => editNotice(notice)}>Edit</button>
                      <button type="button" className="secondary-button" disabled={actingId === notice.id} onClick={() => void setPublished(notice, !notice.published)}>{notice.published ? "Withdraw" : "Publish"}</button>
                      <button type="button" className="secondary-button" onClick={() => setDeleteTarget(notice)}>Delete</button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
            {result.content.length === 0 && <p className="workspace-empty">No notices match this filter.</p>}
            <div className="mt-4 flex items-center justify-between gap-3">
              <button type="button" className="secondary-button" disabled={loading || result.first} onClick={() => { setLoading(true); setPage((current) => Math.max(0, current - 1)); }}>Previous</button>
              <span className="text-sm text-slate-500">Page {result.totalPages === 0 ? 0 : result.page + 1} of {result.totalPages}</span>
              <button type="button" className="secondary-button" disabled={loading || result.last || result.totalPages === 0} onClick={() => { setLoading(true); setPage((current) => current + 1); }}>Next</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
