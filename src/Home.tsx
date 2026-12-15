import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, type ProjectSummary, type VersionInfo } from "./api";
import { createEmptyProject, parseProject } from "./core/schema";
import example from "../fixtures/appartement-test.json";
import { MAX_COMPARED } from "./Compare";

const dateFr = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "medium",
  timeStyle: "short",
});
const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function Home({
  onOpen,
  onCompare,
}: {
  onOpen: (id: string) => void;
  onCompare: (ids: string[]) => void;
}) {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (id: string, on: boolean) =>
    setPicked((l) =>
      on ? [...l.filter((x) => x !== id), id] : l.filter((x) => x !== id),
    );

  const refresh = useCallback(() => {
    api
      .list()
      .then(setProjects)
      .catch((e: unknown) =>
        setError(
          e instanceof ApiError ? e.message : "Liste des projets indisponible.",
        ),
      );
  }, []);
  useEffect(refresh, [refresh]);

  const create = async () => {
    const p = createEmptyProject(
      newId("projet"),
      name.trim() || "Nouveau projet",
      new Date().toISOString(),
    );
    try {
      await api.save(p);
      onOpen(p.id);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Création impossible.");
    }
  };

  const openExample = async () => {
    const r = parseProject({
      ...example,
      id: newId("exemple"),
      updatedAt: new Date().toISOString(),
    });
    if (!r.ok)
      return setError(`L’exemple est invalide : ${r.errors.join(" ; ")}`);
    try {
      await api.save(r.project);
      onOpen(r.project.id);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Ouverture impossible.");
    }
  };

  const fail = (e: unknown, fallback: string) =>
    setError(
      e instanceof ApiError ? [e.message, ...e.details].join(" ") : fallback,
    );

  const duplicate = async (id: string) => {
    try {
      await api.duplicate(id);
      setError(null);
      refresh();
    } catch (e) {
      fail(e, "Duplication impossible.");
    }
  };

  const importFile = async (file: File) => {
    try {
      const r = await api.importProject(file);
      setError(null);
      setNotice(
        r.renamed
          ? "Projet importé. Un projet du même nom existait : le projet importé est rangé à côté, sous un autre nom."
          : "Projet importé.",
      );
      refresh();
    } catch (e) {
      fail(e, "Import impossible.");
    }
  };

  const remove = async (p: ProjectSummary) => {
    const label = "name" in p ? p.name : p.id;
    if (!window.confirm(`Supprimer définitivement le projet « ${label} » ?`))
      return;
    try {
      await api.remove(p.id);
      refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Suppression impossible.");
    }
  };

  return (
    <div className="home">
      <header>
        <div>
          <h1>Mon Plan 3D</h1>
          <p className="intro">
            Retrace ton logement, transforme-le et vois combien ça coûte.
          </p>
        </div>
        <form
          className="new-project"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <div className="field">
            <label htmlFor="new-name">Nom du projet</label>
            <input
              id="new-name"
              placeholder="Mon appartement"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <button className="btn btn-primary" type="submit">
            Nouveau projet
          </button>
          <button
            className="btn"
            type="button"
            onClick={() => importInput.current?.click()}
            data-testid="project-import"
          >
            Importer un projet
          </button>
          <input
            ref={importInput}
            type="file"
            accept=".json,application/json"
            hidden
            data-testid="project-import-file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void importFile(f);
            }}
          />
        </form>
      </header>

      {error && (
        <div className="banner-error" role="alert" style={{ marginBottom: 24 }}>
          {error}
        </div>
      )}

      {notice && (
        <div
          className="callout"
          role="status"
          style={{ marginBottom: 24 }}
          data-testid="home-notice"
        >
          {notice}
        </div>
      )}

      {projects === null && !error && <p>Chargement…</p>}

      {projects?.length === 0 && (
        <div className="empty">
          <h2>Aucun projet pour l’instant</h2>
          <p>
            Crée un projet pour tracer ton logement, ou ouvre l’appartement
            d’exemple pour découvrir l’application.
          </p>
          <button
            className="btn"
            type="button"
            onClick={() => void openExample()}
          >
            Ouvrir l’appartement d’exemple
          </button>
        </div>
      )}

      {projects && projects.filter((p) => !("invalid" in p)).length > 1 && (
        <div className="compare-bar" data-testid="compare-bar">
          <span>
            {picked.length === 0
              ? "Variantes : coche 2 à 4 projets pour comparer leurs plans et leurs coûts. Pour créer une variante, duplique un projet puis modifie la copie."
              : `${picked.length} projet${picked.length > 1 ? "s" : ""} coché${picked.length > 1 ? "s" : ""}.`}
          </span>
          <button
            className="btn btn-primary"
            type="button"
            disabled={picked.length < 2}
            onClick={() => onCompare(picked)}
            data-testid="compare-open"
          >
            Comparer{picked.length >= 2 ? ` (${picked.length})` : ""}
          </button>
        </div>
      )}

      {projects && projects.length > 0 && (
        <ul className="project-list">
          {projects.map((p) => (
            <li key={p.id} className="card" data-testid="project-card">
              {"invalid" in p ? (
                <>
                  <h2>{p.id}</h2>
                  <p className="meta" style={{ color: "var(--error)" }}>
                    ⚠ Fichier abîmé : il n’a pas été modifié.
                  </p>
                  <Restore
                    id={p.id}
                    onRestored={(n) => (
                      setNotice(
                        `« ${n} » est restauré. Le fichier abîmé est gardé de côté.`,
                      ),
                      refresh()
                    )}
                  />
                </>
              ) : (
                <>
                  <div className="card-title">
                    <h2 title={p.name}>{p.name}</h2>
                    <label className="check compare-check">
                      <input
                        type="checkbox"
                        checked={picked.includes(p.id)}
                        disabled={
                          !picked.includes(p.id) &&
                          picked.length >= MAX_COMPARED
                        }
                        onChange={(e) => toggle(p.id, e.target.checked)}
                        data-testid="compare-check"
                      />
                      Comparer
                    </label>
                  </div>
                  <p className="meta">
                    Modifié le {dateFr.format(new Date(p.updatedAt))}
                  </p>
                </>
              )}
              <div className="actions">
                {!("invalid" in p) && (
                  <>
                    <button
                      className="btn"
                      type="button"
                      onClick={() => onOpen(p.id)}
                    >
                      Ouvrir
                    </button>
                    <button
                      className="btn"
                      type="button"
                      onClick={() => void duplicate(p.id)}
                      data-testid="project-duplicate"
                    >
                      Dupliquer
                    </button>
                    <a
                      className="btn"
                      href={api.exportUrl(p.id)}
                      download
                      data-testid="project-export"
                    >
                      Exporter
                    </a>
                  </>
                )}
                <button
                  className="btn btn-link btn-danger"
                  type="button"
                  onClick={() => void remove(p)}
                >
                  Supprimer
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Fichier abîmé : liste des versions précédentes, chacune restaurable si elle est lisible. */
function Restore({
  id,
  onRestored,
}: {
  id: string;
  onRestored: (name: string) => void;
}) {
  const [versions, setVersions] = useState<VersionInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api
      .versions(id)
      .then(setVersions)
      .catch(() => setError("Versions précédentes illisibles."));
  }, [id]);
  const restore = async (v: VersionInfo) => {
    if (
      !window.confirm(
        `Remplacer le fichier abîmé par la version du ${dateFr.format(new Date(v.savedAt))} ?`,
      )
    )
      return;
    try {
      const r = await api.restore(id, v.version);
      onRestored(r.name);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Restauration impossible.");
    }
  };
  if (error) return <p className="meta">{error}</p>;
  if (!versions) return null;
  if (versions.length === 0)
    return <p className="meta">Aucune version précédente n’a été gardée.</p>;
  return (
    <div className="versions" data-testid="project-versions">
      <p className="meta">Versions précédentes :</p>
      <ul>
        {versions.map((v) => (
          <li key={v.version}>
            <span>
              {dateFr.format(new Date(v.savedAt))}
              {v.name ? ` · ${v.name}` : ""}
            </span>
            {v.valid ? (
              <button
                className="btn btn-small"
                type="button"
                onClick={() => void restore(v)}
                data-testid="version-restore"
              >
                Restaurer
              </button>
            ) : (
              <span className="meta">abîmée aussi</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
