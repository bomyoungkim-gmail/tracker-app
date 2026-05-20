import { useEffect, useState } from "react";
import type { ApiTeam, ApiTeamUser } from "../../lib/api.js";
import { useAuth } from "../../ctx/AuthContext.js";

export function TeamsPage() {
  const { api } = useAuth();
  const [teams, setTeams] = useState<ApiTeam[]>([]);
  const [users, setUsers] = useState<ApiTeamUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [newTeamName, setNewTeamName] = useState("");
  const [creating, setCreating] = useState(false);
  const [expandedTeam, setExpandedTeam] = useState<string | null>(null);
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState("");

  async function load() {
    setLoading(true);
    try {
      const [t, u] = await Promise.all([api.getTeams(), api.getTeamUsers()]);
      setTeams(t);
      setUsers(u);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [api]); // eslint-disable-line

  async function createTeam() {
    if (!newTeamName.trim()) return;
    setCreating(true);
    try {
      await api.createTeam(newTeamName.trim());
      setNewTeamName("");
      await load();
    } finally {
      setCreating(false);
    }
  }

  async function addMember(teamId: string) {
    if (!selectedUserId) return;
    await api.addTeamMember(teamId, selectedUserId);
    setAddingTo(null);
    setSelectedUserId("");
    await load();
  }

  async function removeMember(teamId: string, userId: string) {
    await api.removeTeamMember(teamId, userId);
    await load();
  }

  if (loading && teams.length === 0) {
    return <p style={{ textAlign: "center", color: "var(--color-text-secondary)", padding: 32 }}>Carregando…</p>;
  }

  return (
    <div style={{ maxWidth: 760, margin: "0 auto" }}>
      <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 24 }}>Equipes</h2>

      {/* Create team */}
      <div style={{ display: "flex", gap: 10, marginBottom: 28 }}>
        <input
          value={newTeamName}
          onChange={e => setNewTeamName(e.target.value)}
          onKeyDown={e => e.key === "Enter" && createTeam()}
          placeholder="Nome da nova equipe"
          style={{ flex: 1, fontSize: 14 }}
        />
        <button onClick={createTeam} disabled={creating || !newTeamName.trim()} style={{ background: "var(--color-primary)", color: "#fff", fontSize: 14 }}>
          {creating ? "…" : "Criar equipe"}
        </button>
      </div>

      {teams.length === 0 ? (
        <p style={{ textAlign: "center", color: "var(--color-text-secondary)", padding: 32 }}>Nenhuma equipe criada.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {teams.map(team => {
            const isExpanded = expandedTeam === team.id;
            const memberUserIds = new Set(team.members.map(m => m.user.id));
            const availableUsers = users.filter(u => !memberUserIds.has(u.id));

            return (
              <div key={team.id} style={{ background: "var(--color-surface)", borderRadius: "var(--radius)", boxShadow: "var(--shadow)", overflow: "hidden" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", cursor: "pointer" }}
                  onClick={() => setExpandedTeam(isExpanded ? null : team.id)}>
                  <span style={{ flex: 1, fontWeight: 600 }}>{team.name}</span>
                  <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>
                    Gestor: {team.manager.name} · {team.members.length} membro(s)
                  </span>
                  <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>{isExpanded ? "▲" : "▼"}</span>
                </div>

                {isExpanded && (
                  <div style={{ borderTop: "1px solid var(--color-border)", padding: "12px 16px" }}>
                    {team.members.length === 0 ? (
                      <p style={{ fontSize: 13, color: "var(--color-text-secondary)", marginBottom: 12 }}>Sem membros ainda.</p>
                    ) : (
                      <div style={{ marginBottom: 12 }}>
                        {team.members.map(m => (
                          <div key={m.user.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--color-border)" }}>
                            <div style={{ flex: 1 }}>
                              <span style={{ fontWeight: 500, fontSize: 13 }}>{m.user.name}</span>
                              <span style={{ fontSize: 12, color: "var(--color-text-secondary)", marginLeft: 8 }}>{m.user.email}</span>
                            </div>
                            <button onClick={() => removeMember(team.id, m.user.id)}
                              style={{ background: "var(--color-danger)", color: "#fff", fontSize: 12, padding: "2px 8px" }}>
                              Remover
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {addingTo === team.id ? (
                      <div style={{ display: "flex", gap: 8 }}>
                        <select value={selectedUserId} onChange={e => setSelectedUserId(e.target.value)}
                          style={{ flex: 1, fontSize: 13, padding: "4px 8px", borderRadius: 6, border: "1px solid var(--color-border)" }}>
                          <option value="">Selecionar membro…</option>
                          {availableUsers.map(u => (
                            <option key={u.id} value={u.id}>{u.name} ({u.email})</option>
                          ))}
                        </select>
                        <button onClick={() => addMember(team.id)} disabled={!selectedUserId}
                          style={{ background: "var(--color-primary)", color: "#fff", fontSize: 12 }}>Adicionar</button>
                        <button onClick={() => { setAddingTo(null); setSelectedUserId(""); }}
                          style={{ background: "var(--color-border)", fontSize: 12 }}>Cancelar</button>
                      </div>
                    ) : (
                      <button onClick={() => { setAddingTo(team.id); setSelectedUserId(""); }}
                        style={{ background: "var(--color-border)", fontSize: 13 }} disabled={availableUsers.length === 0}>
                        + Adicionar membro
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
