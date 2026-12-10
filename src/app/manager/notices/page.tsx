"use client";

import { useEffect, useState, type FormEvent } from "react";
import Pagination, {
  type PagedResponse,
} from "@/components/common/pagination";
import { DataStatus, LoadingIndicator } from "@/components/common/loading-indicator";
import Workspace from "@/components/common/workspace";
import { apiRequest } from "@/lib/api";

type Notice = {
  id: string;
  title: string;
  body: string;
  published: boolean;
  publishedAt: string | null;
  createdByName: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

type PublishedFilter = "" | "true" | "false";

const PAGE_SIZE = 10;
const emptyForm = { title: "", body: "", published: false };

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function ManagerNoticesPage() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [page, setPage] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [publishedFilter, setPublishedFilter] = useState<PublishedFilter>("");
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [actionKey, setActionKey] = useState("");
  const [editingId, setEditingId] = useState("");
  const [form, setForm] = useState(emptyForm);

  useEffect(() => {
    const controller = new AbortController();
    const filter =
      publishedFilter === "" ? "" : `&published=${publishedFilter}`;

    apiRequest<PagedResponse<Notice>>(
      `notices/manage?page=${page}&size=${PAGE_SIZE}${filter}`,
      { signal: controller.signal }
    )
      .then((response) => {
        if (controller.signal.aborted) return;
        setNotices(Array.isArray(response.content) ? response.content : []);
        setTotalElements(response.totalElements ?? 0);
        setTotalPages(response.totalPages ?? 0);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setNotices([]);
        setError(
          cause instanceof Error
            ? `Could not load notices: ${cause.message}`
            : "Could not load notices."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [page, publishedFilter, reloadKey]);

  function reload() {
    setLoading(true);
    setError("");
    setReloadKey((key) => key + 1);
  }

  function changeFilter(value: PublishedFilter) {
    setPublishedFilter(value);
    setPage(0);
    setLoading(true);
    setError("");
  }

  function changePage(nextPage: number) {
    if (nextPage === page) return;
    setPage(nextPage);
    setLoading(true);
    setError("");
  }

  function editNotice(notice: Notice) {
    setEditingId(notice.id);
    setForm({
      title: notice.title,
      body: notice.body,
      published: notice.published,
    });
    setError("");
    setSuccess("");
  }

  function cancelEdit() {
    setEditingId("");
    setForm(emptyForm);
  }

  async function saveNotice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionKey("save");
    setError("");
    setSuccess("");
    try {
      const payload = {
        title: form.title.trim(),
        body: form.body.trim(),
        published: form.published,
      };
      await apiRequest(
        editingId ? `notices/${editingId}` : "notices",
        {
          method: editingId ? "PUT" : "POST",
          body: JSON.stringify(payload),
        }
      );
      setSuccess(editingId ? "Notice updated." : "Notice created.");
      cancelEdit();
      reload();
    } catch (cause: unknown) {
      setError(
        cause instanceof Error ? cause.message : "Unable to save the notice."
      );
    } finally {
      setActionKey("");
    }
  }

  async function setPublished(notice: Notice, published: boolean) {
    setActionKey(`publish-${notice.id}`);
    setError("");
    setSuccess("");
    try {
      await apiRequest(
        `notices/${notice.id}/${published ? "publish" : "withdraw"}`,
        { method: "PATCH" }
      );
      setSuccess(
        published
          ? `"${notice.title}" is now published.`
          : `"${notice.title}" was withdrawn from public view.`
      );
      reload();
    } catch (cause: unknown) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to change the notice status."
      );
    } finally {
      setActionKey("");
    }
  }

  async function deleteNotice(notice: Notice) {
    if (
      !window.confirm(
        `Delete the notice "${notice.title}"? This cannot be undone.`
      )
    ) {
      return;
    }
    setActionKey(`delete-${notice.id}`);
    setError("");
    setSuccess("");
    try {
      await apiRequest(`notices/${notice.id}`, { method: "DELETE" });
      setSuccess("Notice deleted.");
      if (editingId === notice.id) cancelEdit();
      reload();
    } catch (cause: unknown) {
      setError(
        cause instanceof Error ? cause.message : "Unable to delete the notice."
      );
    } finally {
      setActionKey("");
    }
  }

  return (
    <Workspace
      role="manager"
      title="Hospital notices"
      description="Publish, withdraw, edit and delete the notices shown on the public site and patient dashboard."
    >
      <div className="space-y-6">
        <section className="card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">
                {editingId ? "Edit notice" : "Create a notice"}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Published notices are visible to guests and patients. Drafts
                stay in the manager workspace.
              </p>
            </div>
            {editingId && (
              <button type="button" className="secondary-button" onClick={cancelEdit}>
                Cancel edit
              </button>
            )}
          </div>

          <form onSubmit={saveNotice} className="mt-4 grid gap-4">
            <label className="text-sm font-medium">
              Title
              <input
                className="field mt-1"
                required
                maxLength={150}
                value={form.title}
                onChange={(event) =>
                  setForm({ ...form, title: event.target.value })
                }
              />
            </label>
            <label className="text-sm font-medium">
              Notice body
              <textarea
                className="field mt-1 min-h-32"
                required
                maxLength={4000}
                value={form.body}
                onChange={(event) =>
                  setForm({ ...form, body: event.target.value })
                }
              />
            </label>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={form.published}
                onChange={(event) =>
                  setForm({ ...form, published: event.target.checked })
                }
              />
              Publish immediately
            </label>
            <div>
              <button
                className="primary-button"
                type="submit"
                disabled={actionKey === "save"}
              >
                {actionKey === "save"
                  ? "Saving…"
                  : editingId
                    ? "Save notice"
                    : "Create notice"}
              </button>
            </div>
          </form>
        </section>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">
            {error}
          </p>
        )}
        {success && (
          <p role="status" className="rounded-lg bg-green-50 p-4 text-sm text-green-800">
            {success}
          </p>
        )}

        <section className="card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold">All notices</h2>
            <label className="text-sm font-medium">
              Status
              <select
                className="field mt-1"
                value={publishedFilter}
                onChange={(event) =>
                  changeFilter(event.target.value as PublishedFilter)
                }
              >
                <option value="">All</option>
                <option value="true">Published</option>
                <option value="false">Drafts</option>
              </select>
            </label>
          </div>

          {loading ? (
            <p className="mt-4 text-slate-500">
              <LoadingIndicator label="Loading notices…" />
            </p>
          ) : (
            <>
              <DataStatus
                count={notices.length}
                noun="notices"
                className="mt-3 text-sm text-slate-500"
                emptyMessage="No notices match this filter."
              />
              <ul className="mt-3 divide-y">
                {notices.map((notice) => (
                  <li key={notice.id} className="py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {notice.title}{" "}
                          <span
                            className={`ml-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
                              notice.published
                                ? "bg-green-100 text-green-800"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {notice.published ? "Published" : "Draft"}
                          </span>
                        </p>
                        <p className="mt-1 whitespace-pre-line text-sm text-slate-600">
                          {notice.body}
                        </p>
                        <p className="mt-2 text-xs text-slate-500">
                          Created {formatDate(notice.createdAt)}
                          {notice.createdByName
                            ? ` by ${notice.createdByName}`
                            : ""}
                          {notice.publishedAt
                            ? ` · Published ${formatDate(notice.publishedAt)}`
                            : ""}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="secondary-button px-2 py-1 text-xs"
                          onClick={() => editNotice(notice)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="secondary-button px-2 py-1 text-xs"
                          disabled={actionKey === `publish-${notice.id}`}
                          onClick={() =>
                            void setPublished(notice, !notice.published)
                          }
                        >
                          {notice.published ? "Withdraw" : "Publish"}
                        </button>
                        <button
                          type="button"
                          className="secondary-button px-2 py-1 text-xs text-rose-700"
                          disabled={actionKey === `delete-${notice.id}`}
                          onClick={() => void deleteNotice(notice)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              <Pagination
                page={page}
                pageSize={PAGE_SIZE}
                totalElements={totalElements}
                totalPages={totalPages}
                onPageChange={changePage}
                label="notices"
              />
            </>
          )}
        </section>
      </div>
    </Workspace>
  );
}
