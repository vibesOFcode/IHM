import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { fetchAgents, fetchUsers } from "../api/endpoints";
import type { AgentSummary, UserSummary } from "../api/types";
import { MOCK_STATE_CHANGED_EVENT } from "../mocks/store";

const USER_STORAGE_KEY = "uc04.active-user";

const FALLBACK_USERS: UserSummary[] = [
  {
    id: "usr-salma",
    nom: "Salma El Idrissi",
    email: "salma.elidrissi@supervision-ia.ma",
    role: "gestionnaire",
    expert: false,
    perimetres: ["remboursements", "reclamations"],
    actif: true,
  },
  {
    id: "usr-noura",
    nom: "Noura Benali",
    email: "noura.benali@supervision-ia.ma",
    role: "gestionnaire",
    expert: true,
    perimetres: ["remboursements", "factures", "reclamations"],
    actif: true,
  },
];

interface SessionContextValue {
  currentUser: UserSummary;
  managerUsers: UserSummary[];
  allUsers: UserSummary[];
  agents: AgentSummary[];
  setCurrentUserId: (id: string) => void;
  refreshReferences: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [allUsers, setAllUsers] = useState<UserSummary[]>(FALLBACK_USERS);
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [currentUserId, setCurrentUserIdState] = useState<string>(() => {
    if (typeof localStorage === "undefined") return "usr-salma";
    const saved = localStorage.getItem(USER_STORAGE_KEY);
    return saved === "usr-noura" ? "usr-noura" : "usr-salma";
  });

  const setCurrentUserId = useCallback((id: string) => {
    setCurrentUserIdState(id);
    try {
      localStorage.setItem(USER_STORAGE_KEY, id);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const refreshReferences = useCallback(async () => {
    try {
      const [usersRes, agentsRes] = await Promise.all([
        fetchUsers(currentUserId),
        fetchAgents(currentUserId),
      ]);
      if (usersRes.items.length > 0) setAllUsers(usersRes.items);
      setAgents(agentsRes.items);
    } catch {
      // Keep previous reference lists on transient simulated network error
    }
  }, [currentUserId]);

  useEffect(() => {
    void refreshReferences();
  }, [refreshReferences]);

  useEffect(() => {
    const onDemoChange = () => {
      void refreshReferences();
    };
    window.addEventListener(MOCK_STATE_CHANGED_EVENT, onDemoChange);
    return () => window.removeEventListener(MOCK_STATE_CHANGED_EVENT, onDemoChange);
  }, [refreshReferences]);

  const managerUsers = useMemo(
    () => allUsers.filter((u) => u.role === "gestionnaire" && u.actif),
    [allUsers],
  );

  const currentUser = useMemo(
    () => managerUsers.find((u) => u.id === currentUserId) ?? managerUsers[0] ?? FALLBACK_USERS[0],
    [managerUsers, currentUserId],
  );

  const value = useMemo<SessionContextValue>(
    () => ({
      currentUser,
      managerUsers,
      allUsers,
      agents,
      setCurrentUserId,
      refreshReferences,
    }),
    [currentUser, managerUsers, allUsers, agents, setCurrentUserId, refreshReferences],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used within SessionProvider");
  return ctx;
}
