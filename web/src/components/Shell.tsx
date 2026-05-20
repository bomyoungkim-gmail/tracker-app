import React from "react";
import { NavLink } from "react-router-dom";
import { useAuth } from "../ctx/AuthContext.js";

export function Shell({ children }: { children: React.ReactNode }) {
  const { auth, logout } = useAuth();

  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: "100vh" }}>
      <nav style={{
        display: "flex", alignItems: "center", gap: 16, padding: "10px 24px",
        background: "var(--color-surface)", borderBottom: "1px solid var(--color-border)",
        boxShadow: "var(--shadow)"
      }}>
        <span style={{ fontWeight: 700, fontSize: 16, marginRight: 8 }}>Lawrence</span>
        <NavLink to="/timetrack/day" style={navStyle}>Dia</NavLink>
        <NavLink to="/timetrack/week" style={navStyle}>Semana</NavLink>
        <NavLink to="/timetrack/month" style={navStyle}>Mês</NavLink>
        <NavLink to="/timetrack/matter" style={navStyle}>Por Matter</NavLink>
        <NavLink to="/submissions" style={navStyle}>Submissões</NavLink>
        {(auth?.user.role === "MANAGER" || auth?.user.role === "FIRM_ADMIN") && (
          <NavLink to="/manager" style={navStyle}>Equipe</NavLink>
        )}
        {(auth?.user.role === "MANAGER" || auth?.user.role === "FIRM_ADMIN") && (
          <NavLink to="/settings/teams" style={navStyle}>Equipes</NavLink>
        )}
        {auth?.user.role === "FIRM_ADMIN" && (
          <NavLink to="/settings/org" style={navStyle}>Config. Firma</NavLink>
        )}
        <NavLink to="/download" style={navStyle}>Download</NavLink>
        <NavLink to="/account/privacy" style={navStyle}>Privacidade</NavLink>
        <span style={{ marginLeft: "auto", color: "var(--color-text-secondary)", fontSize: 13 }}>
          {auth?.user.name}
        </span>
        <button onClick={logout} style={{ background: "transparent", color: "var(--color-text-secondary)", padding: "4px 10px" }}>
          Sair
        </button>
      </nav>
      <main style={{ flex: 1, padding: "24px" }}>
        {children}
      </main>
    </div>
  );
}

function navStyle({ isActive }: { isActive: boolean }): React.CSSProperties {
  return {
    color: isActive ? "var(--color-primary)" : "var(--color-text)",
    fontWeight: isActive ? 600 : 400,
    padding: "4px 8px",
    borderRadius: "var(--radius)",
    background: isActive ? "#eff6ff" : "transparent",
  };
}
