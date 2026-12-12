import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  Loader2,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { deleteContextDocument, uploadContextDocument } from '../../lib/api';
import {
  DOC_TYPES,
  LOBS,
  type ContextDocument,
  type DocumentType,
  type LineOfBusiness,
} from '../../shared/types';
import { formatFileSize } from '../../utils/sapUtils';

interface ContextLibraryTabProps {
  documents: ContextDocument[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

export function ContextLibraryTab({
  documents,
  loading,
  onRefresh,
}: ContextLibraryTabProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);

  const [scopeItemId, setScopeItemId] = useState('');
  const [lob, setLob] = useState<LineOfBusiness>('Finance');
  const [docType, setDocType] = useState<DocumentType>('fact_sheet');
  const [release, setRelease] = useState('2608');

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Table search & filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterLob, setFilterLob] = useState('');
  const [filterDocType, setFilterDocType] = useState('');
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState<ContextDocument | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      if (filterLob && doc.lob !== filterLob) return false;
      if (filterDocType && doc.docType !== filterDocType) return false;
      if (!q) return true;
      return (
        doc.fileName.toLowerCase().includes(q) ||
        doc.scopeItemId.toLowerCase().includes(q) ||
        doc.lob.toLowerCase().includes(q) ||
        doc.release.toLowerCase().includes(q)
      );
    });
  }, [documents, searchQuery, filterLob, filterDocType]);

  const handleFilesAdded = (fileList: FileList | null) => {
    if (!fileList) return;
    const valid: File[] = [];
    const allowedExts = ['.pdf', '.docx', '.txt', '.md'];
    for (const f of Array.from(fileList)) {
      const lower = f.name.toLowerCase();
      if (allowedExts.some((ext) => lower.endsWith(ext))) {
        valid.push(f);
      }
    }
    if (valid.length === 0) {
      setError('Select PDF, DOCX, TXT, or MD files.');
      return;
    }
    setError(null);
    setSelectedFiles((prev) => [...prev, ...valid]);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (selectedFiles.length === 0) {
      setError('Select one or more files to index.');
      return;
    }
    if (!scopeItemId.trim()) {
      setError('Scope Item ID (e.g., BD9, J45) is required.');
      return;
    }

    setUploading(true);
    let completed = 0;
    const failures: string[] = [];

    for (let i = 0; i < selectedFiles.length; i++) {
      const file = selectedFiles[i];
      setUploadProgress(`Indexing ${i + 1} of ${selectedFiles.length}: ${file.name}`);
      try {
        await uploadContextDocument({
          file,
          scopeItemId: scopeItemId.trim().toUpperCase(),
          lob,
          docType,
          release: release.trim() || '2608',
        });
        completed += 1;
      } catch (err) {
        failures.push(`${file.name}: ${err instanceof Error ? err.message : 'Upload failed'}`);
      }
    }

    setUploading(false);
    setUploadProgress(null);
    await onRefresh();

    if (failures.length > 0) {
      setError(failures.join(' | '));
    }
    if (completed > 0) {
      setSuccess(
        `Indexed ${completed} document${completed === 1 ? '' : 's'} into the Gemini File Search Store.`,
      );
      setSelectedFiles([]);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteDoc) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteContextDocument(confirmDeleteDoc.id);
      setConfirmDeleteDoc(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete document.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Uploader Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-slate-900">
            Index SAP Best Practices Documents
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Upload Scope Item fact sheets, process flows, set-up guides, or test scripts (PDF,
            DOCX, TXT, MD) into the Gemini File Search Store using{' '}
            <code className="font-mono text-[11px] bg-slate-100 px-1 py-0.5 rounded">
              models/gemini-embedding-2
            </code>
            .
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleUploadSubmit} className="space-y-4">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="lib-scope-id" className="block text-xs font-medium text-slate-700 mb-1">
                Scope Item ID
              </label>
              <input
                id="lib-scope-id"
                type="text"
                value={scopeItemId}
                onChange={(e) => setScopeItemId(e.target.value)}
                placeholder="BD9"
                maxLength={32}
                required
                className="w-full px-3 py-2 text-xs font-mono uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="lib-lob" className="block text-xs font-medium text-slate-700 mb-1">
                Line of Business
              </label>
              <select
                id="lib-lob"
                value={lob}
                onChange={(e) => setLob(e.target.value as LineOfBusiness)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              >
                {LOBS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="lib-doctype" className="block text-xs font-medium text-slate-700 mb-1">
                Document Type
              </label>
              <select
                id="lib-doctype"
                value={docType}
                onChange={(e) => setDocType(e.target.value as DocumentType)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              >
                {DOC_TYPES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="lib-release" className="block text-xs font-medium text-slate-700 mb-1">
                SAP Release
              </label>
              <input
                id="lib-release"
                type="text"
                value={release}
                onChange={(e) => setRelease(e.target.value)}
                placeholder="2608"
                maxLength={32}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* Drag-and-drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              handleFilesAdded(e.dataTransfer.files);
            }}
            className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors ${
              dragActive
                ? 'border-blue-600 bg-blue-50/40'
                : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.txt,.md"
              onChange={(e) => {
                handleFilesAdded(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            <FileUp className="w-6 h-6 text-slate-400 mx-auto mb-2" />
            <p className="text-xs text-slate-700 font-medium">
              Drag and drop SAP Scope Item documents here, or{' '}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-blue-700 hover:underline font-semibold"
              >
                browse files
              </button>
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Supports PDF, DOCX, TXT, and MD (multiple files allowed, up to 25 MB each)
            </p>
          </div>

          {selectedFiles.length > 0 && (
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 bg-white">
              {selectedFiles.map((file, idx) => (
                <div
                  key={`${file.name}-${idx}`}
                  className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-slate-800 truncate block">{file.name}</span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400">
                      {formatFileSize(file.size)}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove queued file ${file.name}`}
                    onClick={() =>
                      setSelectedFiles((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-slate-400 hover:text-red-600 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between gap-4">
            <span className="text-xs text-slate-500">
              {uploadProgress || `${selectedFiles.length} file(s) queued`}
            </span>
            <button
              type="submit"
              disabled={uploading || selectedFiles.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <span>{uploading ? 'Indexing...' : 'Upload & Index Documents'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Indexed Documents Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Indexed Context Library
            </h2>
            <p className="text-xs text-slate-500">
              <span className="font-mono tabular-nums">{filteredDocs.length}</span> of{' '}
              <span className="font-mono tabular-nums">{documents.length}</span> documents
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search file or Scope ID..."
                aria-label="Search indexed documents"
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 w-48"
              />
            </div>

            <select
              value={filterLob}
              onChange={(e) => setFilterLob(e.target.value)}
              aria-label="Filter by Line of Business"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            >
              <option value="">All LOBs</option>
              {LOBS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>

            <select
              value={filterDocType}
              onChange={(e) => setFilterDocType(e.target.value)}
              aria-label="Filter by Document Type"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            >
              <option value="">All Types</option>
              {DOC_TYPES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-4 font-semibold">Scope ID</th>
                <th className="py-2.5 px-4 font-semibold">Document</th>
                <th className="py-2.5 px-4 font-semibold">Line of Business</th>
                <th className="py-2.5 px-4 font-semibold">Type</th>
                <th className="py-2.5 px-4 font-semibold">Release</th>
                <th className="py-2.5 px-4 font-semibold text-right">Size</th>
                <th className="py-2.5 px-4 font-semibold">Status</th>
                <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    Loading context library...
                  </td>
                </tr>
              ) : filteredDocs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    No context documents match the current filters. Upload SAP Best Practices
                    documents above to populate the File Search Store.
                  </td>
                </tr>
              ) : (
                filteredDocs.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {doc.scopeItemId}
                    </td>
                    <td className="py-3 px-4 text-slate-800 max-w-[260px] truncate" title={doc.fileName}>
                      {doc.fileName}
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{doc.lob}</td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {DOC_TYPES.find((d) => d.value === doc.docType)?.label ?? doc.docType}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {doc.release}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 text-right whitespace-nowrap">
                      {formatFileSize(doc.fileSize)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {doc.status === 'ready' && (
                        <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Ready</span>
                        </span>
                      )}
                      {doc.status === 'indexing' && (
                        <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Indexing</span>
                        </span>
                      )}
                      {doc.status === 'error' && (
                        <span
                          title={doc.errorMessage || 'Indexing error'}
                          className="inline-flex items-center gap-1.5 text-red-700 font-medium cursor-help"
                        >
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>Error</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        aria-label={`Delete document ${doc.fileName}`}
                        onClick={() => setConfirmDeleteDoc(doc)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 rounded-md transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Delete Confirmation Modal */}
      {confirmDeleteDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-doc-title"
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm p-6">
            <h3 id="delete-doc-title" className="text-base font-semibold text-slate-900 mb-2">
              Delete Indexed Document
            </h3>
            <p className="text-sm text-slate-600 mb-5">
              Remove <strong>{confirmDeleteDoc.fileName}</strong> ({confirmDeleteDoc.scopeItemId})
              from both Gemini File Search and Firestore?
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteDoc(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="px-3.5 py-2 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Delete Document'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
