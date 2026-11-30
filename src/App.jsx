import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutDashboard,
  MessageSquare,
  Bot,
  Wallet,
  CheckCircle2,
  XCircle,
  Edit3,
  Clock,
  ShieldCheck,
  Calendar,
  TrendingUp,
  Megaphone,
  UserCheck,
  Link2,
  Send,
  Plus,
  Trash2,
  Sun,
  Check,
  Lock,
  LogOut,
  RefreshCw,
  Sparkles,
  Server,
  AlertCircle,
  Sliders,
} from "lucide-react";

const TOKEN_KEY = "cj_jancieli_auth_token_v1";
const API_URL_KEY = "cj_jancieli_api_url_v1";
const DEFAULT_API_URL = "https://central-juridica-api.onrender.com";

/**
 * Resolve a URL inicial da API (priorizando VITE_API_URL da Vercel).
 */
function getInitialApiUrl() {
  try {
    const envUrl =
      typeof import.meta !== "undefined" && import.meta.env?.VITE_API_URL
        ? String(import.meta.env.VITE_API_URL).trim()
        : "";
    const chosen = (envUrl || DEFAULT_API_URL).replace(/\/+$/, "");
    window.localStorage.setItem(API_URL_KEY, chosen);
    return chosen;
  } catch {
    return DEFAULT_API_URL;
  }
}

/**
 * Formata valores numéricos em Real Brasileiro (BRL).
 */
function formatBRL(value) {
  const num = Number(value) || 0;
  return num.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export default function App() {
  // Autenticação e conexão com o backend (server.js)
  const [apiUrl, setApiUrl] = useState(getInitialApiUrl);
  const [token, setToken] = useState(() => {
    try {
      return window.localStorage.getItem(TOKEN_KEY) || "";
    } catch {
      return "";
    }
  });
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  // Estado sincronizado do servidor
  const [state, setState] = useState(null);
  const [activeTab, setActiveTab] = useState("painel");
  const [syncing, setSyncing] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [serverError, setServerError] = useState("");

  // Controles de interface
  const [selectedClientId, setSelectedClientId] = useState("");
  const [editingApprovalId, setEditingApprovalId] = useState(null);
  const [editingApprovalText, setEditingApprovalText] = useState("");
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetPasswordInput, setResetPasswordInput] = useState("");
  const [confirmDeleteClientId, setConfirmDeleteClientId] = useState("");
  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState("");
  const [morningBriefPreview, setMorningBriefPreview] = useState("");

  // Rascunhos do modal "Vincular Contas"
  const [connDrafts, setConnDrafts] = useState({});
  const [testResults, setTestResults] = useState({});
  const wasConnectModalOpenRef = useRef(false);

  // Controle para evitar que o sync de 15s apague textos em digitação
  const settingsInitializedRef = useRef(false);
  const cashInitializedRef = useRef(false);

  // Formulário SDR (CRM)
  const [sdrLeadName, setSdrLeadName] = useState("");
  const [sdrLeadPhone, setSdrLeadPhone] = useState("");
  const [sdrLeadArea, setSdrLeadArea] = useState("Direito Trabalhista");
  const [sdrLeadAdSource, setSdrLeadAdSource] = useState("");
  const [sdrLeadSlot, setSdrLeadSlot] = useState("");
  const [sdrLeadSummary, setSdrLeadSummary] = useState("");

  // Resposta & edição de etapa do cliente selecionado
  const [replyDraftInput, setReplyDraftInput] = useState("");
  const [clientStageInput, setClientStageInput] = useState("");
  const [clientDealValueInput, setClientDealValueInput] = useState("");

  // Formulário de edição de regras dos Agentes + Treinamento do Escritório
  const [editingAgentId, setEditingAgentId] = useState(null);
  const [editingAgentRule, setEditingAgentRule] = useState("");
  const [morningHourInput, setMorningHourInput] = useState("8");
  const [maxCostInput, setMaxCostInput] = useState("500");
  const [trainingPromptInput, setTrainingPromptInput] = useState("");

  // Formulário Marketing (Tráfego & Social Media)
  const [campaignName, setCampaignName] = useState("");
  const [campaignExternalId, setCampaignExternalId] = useState("");
  const [campaignSpend, setCampaignSpend] = useState("");
  const [campaignLeads, setCampaignLeads] = useState("");
  const [campaignClosedDeals, setCampaignClosedDeals] = useState("");
  const [campaignRevenue, setCampaignRevenue] = useState("");

  const [carouselTopic, setCarouselTopic] = useState("");
  const [carouselArea, setCarouselArea] = useState("Direito Trabalhista");
  const [carouselNotes, setCarouselNotes] = useState("");

  // Formulário Financeiro
  const [openingBalanceInput, setOpeningBalanceInput] = useState("0");
  const [txType, setTxType] = useState("entrada");
  const [txClient, setTxClient] = useState("");
  const [txPhone, setTxPhone] = useState("");
  const [txDescription, setTxDescription] = useState("");
  const [txAmount, setTxAmount] = useState("");
  const [txDueDate, setTxDueDate] = useState("");

  // Formulário Rotinas
  const [routineTime, setRoutineTime] = useState("");
  const [routineTitle, setRoutineTitle] = useState("");
  const [routineOwner, setRoutineOwner] = useState("Assistente Pessoal");

  const notify = useCallback((msg) => {
    setToastMessage(msg);
    window.clearTimeout(window.__cjToastTimer);
    window.__cjToastTimer = window.setTimeout(() => setToastMessage(""), 4500);
  }, []);

  const handleLogout = useCallback(() => {
    try {
      window.localStorage.removeItem(TOKEN_KEY);
    } catch {
      // ignora
    }
    settingsInitializedRef.current = false;
    cashInitializedRef.current = false;
    setToken("");
    setState(null);
    setServerError("");
  }, []);

  /**
   * Cliente HTTP centralizado com Bearer Token para conversar com server.js.
   */
  const apiFetch = useCallback(
    async (endpoint, options = {}) => {
      const cleanBase = apiUrl.replace(/\/+$/, "");
      const headers = {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const resp = await fetch(`${cleanBase}${endpoint}`, {
        ...options,
        headers,
      });

      const data = await resp.json().catch(() => ({}));
      if (resp.status === 401) {
        handleLogout();
        throw new Error(data.error || "Sessão expirada. Faça login novamente.");
      }
      if (!resp.ok) {
        throw new Error(data.error || data.message || `Erro HTTP ${resp.status}`);
      }
      return data;
    },
    [apiUrl, token, handleLogout]
  );

  /**
   * Busca o estado completo real no server.js sem sobrescrever textos em digitação.
   */
  const fetchServerState = useCallback(
    async (silent = false) => {
      if (!token) return;
      if (!silent) setSyncing(true);
      try {
        const data = await apiFetch("/api/state");
        setState(data);
        setServerError("");

        if (!cashInitializedRef.current) {
          setOpeningBalanceInput(
            String(data.morningCashCheck?.openingBalance ?? 0)
          );
          cashInitializedRef.current = true;
        }
        if (!settingsInitializedRef.current) {
          setMorningHourInput(String(data.settings?.morningBriefHour ?? 8));
          setMaxCostInput(String(data.settings?.maxCostPerContract ?? 500));
          setTrainingPromptInput(data.settings?.firmTrainingPrompt || "");
          settingsInitializedRef.current = true;
        }
      } catch (err) {
        setServerError(
          err.message ||
            "Não foi possível conectar ao servidor (server.js). Verifique se ele está rodando."
        );
      } finally {
        if (!silent) setSyncing(false);
      }
    },
    [token, apiFetch]
  );

  // Carrega estado ao logar e sincroniza a cada 15 segundos
  useEffect(() => {
    if (!token) return;
    fetchServerState(false);
    const timer = window.setInterval(() => {
      fetchServerState(true);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [token, fetchServerState]);

  // Atualiza rascunhos do modal apenas no momento em que ele é aberto
  useEffect(() => {
    if (
      showConnectModal &&
      !wasConnectModalOpenRef.current &&
      state?.connections
    ) {
      setConnDrafts({
        whatsappBusinessApi: { ...state.connections.whatsappBusinessApi },
        googleCalendar: { ...state.connections.googleCalendar },
        adsMeta: { ...state.connections.adsMeta },
        financeiroPix: { ...state.connections.financeiroPix },
        openai: { ...state.connections.openai },
      });
    }
    wasConnectModalOpenRef.current = showConnectModal;
  }, [showConnectModal, state]);

  // Mantém seleção de cliente consistente
  useEffect(() => {
    if (!state?.clients?.length) {
      setSelectedClientId("");
      return;
    }
    if (!selectedClientId || !state.clients.some((c) => c.id === selectedClientId)) {
      setSelectedClientId(state.clients[0].id);
    }
  }, [state?.clients, selectedClientId]);

  const selectedClient = useMemo(() => {
    if (!state?.clients?.length) return null;
    return (
      state.clients.find((c) => c.id === selectedClientId) || state.clients[0]
    );
  }, [state?.clients, selectedClientId]);

  useEffect(() => {
    if (selectedClient) {
      setReplyDraftInput(selectedClient.lastReplyDraft || "");
      setClientStageInput(selectedClient.stage || "");
      setClientDealValueInput(String(selectedClient.dealValue || ""));
    } else {
      setReplyDraftInput("");
      setClientStageInput("");
      setClientDealValueInput("");
    }
    setConfirmDeleteClientId("");
  }, [selectedClient]);

  // Login na Central Jurídica
  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError("");
    const cleanBase = apiUrl.replace(/\/+$/, "");
    if (!cleanBase) {
      setLoginError("Informe o endereço do servidor backend.");
      return;
    }
    setLoginLoading(true);
    try {
      window.localStorage.setItem(API_URL_KEY, cleanBase);
      const resp = await fetch(`${cleanBase}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: loginPassword }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.token) {
        setLoginError(data.error || "Senha inválida ou servidor indisponível.");
        return;
      }
      window.localStorage.setItem(TOKEN_KEY, data.token);
      setToken(data.token);
      setLoginPassword("");
    } catch {
      setLoginError(
        `Não foi possível conectar em ${cleanBase}. Se o servidor estava dormindo, aguarde 20 segundos e tente novamente.`
      );
    } finally {
      setLoginLoading(false);
    }
  };

  /* =========================================================================
     AÇÕES INTEGRADAS COM O SERVER.JS
  ========================================================================= */

  const handleToggleStrictMode = async () => {
    if (!state) return;
    try {
      const res = await apiFetch("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({ strictApprovalMode: !state.strictApprovalMode }),
      });
      setState(res.state);
      notify(
        res.state.strictApprovalMode
          ? "Aprovação obrigatória ATIVADA: nada sai sem sua aprovação."
          : "Modo Flex ATIVADO: envios e agendamentos diretos."
      );
    } catch (err) {
      notify(err.message);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      const res = await apiFetch("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({
          morningBriefHour: Number(morningHourInput) || 8,
          maxCostPerContract: Number(maxCostInput) || 500,
          firmTrainingPrompt: trainingPromptInput,
        }),
      });
      setState(res.state);
      setMorningHourInput(String(res.state.settings?.morningBriefHour ?? 8));
      setMaxCostInput(String(res.state.settings?.maxCostPerContract ?? 500));
      setTrainingPromptInput(res.state.settings?.firmTrainingPrompt || "");
      notify("Treinamento do escritório e parâmetros salvos no servidor.");
    } catch (err) {
      notify(err.message);
    }
  };

  const handleApproveItem = async (approvalId, customText = null) => {
    setBusyAction(approvalId);
    try {
      const res = await apiFetch(`/api/approvals/${approvalId}/approve`, {
        method: "POST",
        body: JSON.stringify(
          customText ? { proposedAction: customText.trim() } : {}
        ),
      });
      setState(res.state);
      setEditingApprovalId(null);
      setEditingApprovalText("");
      notify(`Aprovado! ${res.executionSummary || ""}`);
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleRejectItem = async (approvalId) => {
    setBusyAction(approvalId);
    try {
      const res = await apiFetch(`/api/approvals/${approvalId}/reject`, {
        method: "POST",
      });
      setState(res.state);
      notify("Rejeitado. Nenhuma ação externa foi disparada.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleRegisterLead = async (e) => {
    e.preventDefault();
    if (!sdrLeadName.trim()) return;
    setBusyAction("sdr-lead");
    try {
      const res = await apiFetch("/api/clients", {
        method: "POST",
        body: JSON.stringify({
          name: sdrLeadName.trim(),
          phone: sdrLeadPhone.trim(),
          area: sdrLeadArea,
          adSource: sdrLeadAdSource.trim() || "WhatsApp Business",
          proposedSlot: sdrLeadSlot.trim(),
          summary: sdrLeadSummary.trim(),
        }),
      });
      setState(res.state);
      if (res.client?.id) setSelectedClientId(res.client.id);
      setSdrLeadName("");
      setSdrLeadPhone("");
      setSdrLeadAdSource("");
      setSdrLeadSlot("");
      setSdrLeadSummary("");
      notify(
        res.state.strictApprovalMode
          ? "Lead qualificado pelo SDR de IA e enviado para aprovação!"
          : "Lead registrado e atendido em Modo Flex."
      );
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleUpdateClientStage = async (e) => {
    e.preventDefault();
    if (!selectedClient) return;
    setBusyAction("client-stage");
    try {
      const res = await apiFetch(`/api/clients/${selectedClient.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          stage: clientStageInput,
          dealValue: Number(clientDealValueInput) || 0,
        }),
      });
      setState(res.state);
      notify("Etapa/valor do contrato atualizado no CRM.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleDeleteClient = async (clientId) => {
    setBusyAction(`del-client-${clientId}`);
    try {
      const res = await apiFetch(`/api/clients/${clientId}`, {
        method: "DELETE",
      });
      setState(res.state);
      setConfirmDeleteClientId("");
      notify("Contato removido do CRM.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleGenerateAiReply = async () => {
    if (!selectedClient) return;
    setBusyAction("ai-reply");
    try {
      const res = await apiFetch(`/api/clients/${selectedClient.id}/ai-reply`, {
        method: "POST",
        body: JSON.stringify({ context: replyDraftInput }),
      });
      setReplyDraftInput(res.draft || "");
      setState(res.state);
      notify("Rascunho gerado pelo Atendimento IA com base no histórico.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleSendClientReply = async (e) => {
    e.preventDefault();
    if (!selectedClient || !replyDraftInput.trim()) return;
    setBusyAction("send-reply");
    try {
      const res = await apiFetch(`/api/clients/${selectedClient.id}/reply`, {
        method: "POST",
        body: JSON.stringify({ text: replyDraftInput.trim() }),
      });
      setState(res.state);
      notify(
        state.strictApprovalMode
          ? "Resposta enviada para a fila de aprovação!"
          : "Resposta disparada."
      );
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleRunPosVenda = async () => {
    setBusyAction("pos-venda");
    try {
      const res = await apiFetch("/api/agents/pos-venda/run", {
        method: "POST",
      });
      setState(res.state);
      const daysInfo = res.postSaleDays || 5;
      const skippedInfo =
        res.skippedByDays > 0
          ? ` (${res.skippedByDays} cliente(s) ainda dentro do prazo de ${daysInfo} dias)`
          : "";
      notify(
        `Pós-Venda IA preparou ${res.queued} mensagem(ns) (prazo: ${daysInfo}d)${skippedInfo}.`
      );
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleToggleAgent = async (agent) => {
    try {
      const res = await apiFetch(`/api/agents/${agent.id}`, {
        method: "PATCH",
        body: JSON.stringify({ active: !agent.active }),
      });
      setState(res.state);
      notify(`${agent.name}: ${!agent.active ? "Ativo" : "Pausado"}.`);
    } catch (err) {
      notify(err.message);
    }
  };

  const handleSaveAgentRule = async (agentId) => {
    if (!editingAgentRule.trim()) return;
    try {
      const res = await apiFetch(`/api/agents/${agentId}`, {
        method: "PATCH",
        body: JSON.stringify({ rule: editingAgentRule.trim() }),
      });
      setState(res.state);
      setEditingAgentId(null);
      setEditingAgentRule("");
      notify("Regra do agente salva.");
    } catch (err) {
      notify(err.message);
    }
  };

  const handleAddCampaign = async (e) => {
    e.preventDefault();
    if (!campaignName.trim()) return;
    setBusyAction("add-cmp");
    try {
      const res = await apiFetch("/api/campaigns", {
        method: "POST",
        body: JSON.stringify({
          adName: campaignName.trim(),
          externalAdId: campaignExternalId.trim(),
          spend: Number(campaignSpend) || 0,
          leads: Number(campaignLeads) || 0,
          closedDeals: Number(campaignClosedDeals) || 0,
          revenueGenerated: Number(campaignRevenue) || 0,
        }),
      });
      setState(res.state);
      setCampaignName("");
      setCampaignExternalId("");
      setCampaignSpend("");
      setCampaignLeads("");
      setCampaignClosedDeals("");
      setCampaignRevenue("");
      notify("Anúncio registrado e analisado pelo Gestor de Tráfego IA.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleSyncMetaAds = async () => {
    setBusyAction("sync-ads");
    try {
      const res = await apiFetch("/api/agents/trafego/sync", {
        method: "POST",
      });
      setState(res.state);
      const note = res.result?.syncedFromMeta
        ? `Meta Ads sincronizado! ${res.result.queuedCuts} corte(s) sugerido(s).`
        : `Cruzamento interno executado (${res.result?.queuedCuts || 0} cortes). ${
            res.result?.syncNote || ""
          }`;
      notify(note);
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleGenerateCarousel = async (e) => {
    e.preventDefault();
    if (!carouselTopic.trim()) return;
    setBusyAction("gen-carousel");
    try {
      const res = await apiFetch("/api/agents/social/generate", {
        method: "POST",
        body: JSON.stringify({
          topic: carouselTopic.trim(),
          area: carouselArea,
          notes: carouselNotes.trim(),
        }),
      });
      setState(res.state);
      setCarouselTopic("");
      setCarouselNotes("");
      notify(
        res.state.strictApprovalMode
          ? "Carrossel de 6 slides (Ética OAB) criado e enviado para aprovação!"
          : "Carrossel de 6 slides (Ética OAB) gerado em Modo Flex."
      );
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleMorningCashCheck = async () => {
    setBusyAction("morning-cash");
    try {
      const res = await apiFetch("/api/finance/morning-check", {
        method: "POST",
        body: JSON.stringify({
          openingBalance: Number(openingBalanceInput) || 0,
        }),
      });
      setState(res.state);
      setOpeningBalanceInput(
        String(res.state.morningCashCheck?.openingBalance ?? 0)
      );
      notify(
        `Caixa da manhã conferido! ${
          res.result?.queuedCollections || 0
        } cobrança(s) de atrasados na fila.`
      );
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleAddTransaction = async (e) => {
    e.preventDefault();
    if (!txClient.trim() || !txDescription.trim() || !Number(txAmount)) return;
    setBusyAction("add-tx");
    try {
      const res = await apiFetch("/api/transactions", {
        method: "POST",
        body: JSON.stringify({
          type: txType,
          client: txClient.trim(),
          phone: txPhone.trim(),
          description: txDescription.trim(),
          amount: Number(txAmount),
          dueDate: txDueDate,
        }),
      });
      setState(res.state);
      setTxClient("");
      setTxPhone("");
      setTxDescription("");
      setTxAmount("");
      setTxDueDate("");
      notify(
        txType === "cobrança"
          ? res.state.strictApprovalMode
            ? "Cobrança registrada e enviada para aprovação."
            : "Cobrança processada em Modo Flex."
          : "Lançamento registrado no caixa."
      );
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleMarkTxPaid = async (txId) => {
    try {
      const res = await apiFetch(`/api/transactions/${txId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "pago" }),
      });
      setState(res.state);
      notify("Pagamento confirmado no caixa do dia!");
    } catch (err) {
      notify(err.message);
    }
  };

  const handleDeleteTransaction = async (txId) => {
    setBusyAction(`del-tx-${txId}`);
    try {
      const res = await apiFetch(`/api/transactions/${txId}`, {
        method: "DELETE",
      });
      setState(res.state);
      setConfirmDeleteTxId("");
      notify("Lançamento financeiro removido.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleAddRoutine = async (e) => {
    e.preventDefault();
    if (!routineTitle.trim()) return;
    try {
      const res = await apiFetch("/api/routines", {
        method: "POST",
        body: JSON.stringify({
          time: routineTime.trim(),
          title: routineTitle.trim(),
          owner: routineOwner,
        }),
      });
      setState(res.state);
      setRoutineTime("");
      setRoutineTitle("");
      notify("Rotina adicionada.");
    } catch (err) {
      notify(err.message);
    }
  };

  const handleToggleRoutine = async (rot) => {
    try {
      const res = await apiFetch(`/api/routines/${rot.id}`, {
        method: "PATCH",
        body: JSON.stringify({ done: !rot.done }),
      });
      setState(res.state);
    } catch (err) {
      notify(err.message);
    }
  };

  const handleDeleteRoutine = async (rotId) => {
    try {
      const res = await apiFetch(`/api/routines/${rotId}`, {
        method: "DELETE",
      });
      setState(res.state);
      notify("Rotina removida.");
    } catch (err) {
      notify(err.message);
    }
  };

  const handleSendMorningBrief = async () => {
    setBusyAction("morning-brief");
    try {
      const res = await apiFetch("/api/agents/assistente/send-morning-brief", {
        method: "POST",
      });
      setState(res.state);
      setMorningBriefPreview(res.result?.text || "");
      notify(
        res.result?.sent
          ? "Resumo da Manhã enviado no WhatsApp da Dra. Jancieli!"
          : res.result?.reason || "Resumo da Manhã gerado na tela."
      );
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleResetBase = async () => {
    if (!resetPasswordInput.trim()) {
      notify("Digite a senha da Dra. Jancieli para confirmar a limpeza.");
      return;
    }
    setBusyAction("reset");
    try {
      const res = await apiFetch("/api/reset", {
        method: "POST",
        body: JSON.stringify({ password: resetPasswordInput }),
      });
      setState(res.state);
      setConfirmReset(false);
      setResetPasswordInput("");
      setMorningBriefPreview("");
      setOpeningBalanceInput("0");
      setMorningHourInput(String(res.state.settings?.morningBriefHour ?? 8));
      setMaxCostInput(String(res.state.settings?.maxCostPerContract ?? 500));
      setTrainingPromptInput(res.state.settings?.firmTrainingPrompt || "");
      notify("Dados operacionais limpos (vínculos de contas preservados).");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  // Modal "Vincular Contas"
  const updateConnDraft = (key, field, value) => {
    setConnDrafts((prev) => ({
      ...prev,
      [key]: {
        ...(prev[key] || {}),
        [field]: value,
      },
    }));
  };

  const handleSaveConnection = async (key, forceConnected = true) => {
    setBusyAction(`conn-${key}`);
    try {
      const fields = { ...(connDrafts[key] || {}), connected: forceConnected };
      const res = await apiFetch("/api/connections", {
        method: "POST",
        body: JSON.stringify({ key, fields }),
      });
      setState(res.state);
      setConnDrafts((prev) => ({
        ...prev,
        [key]: { ...res.state.connections[key] },
      }));
      notify(
        forceConnected
          ? `${res.state.connections[key].label} salvo e vinculado!`
          : `${res.state.connections[key].label} desvinculado.`
      );
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  // Testa o rascunho no servidor sem sobrescrever credenciais válidas caso falhe
  const handleTestConnection = async (key) => {
    setBusyAction(`test-${key}`);
    try {
      const res = await apiFetch(`/api/connections/${key}/test`, {
        method: "POST",
        body: JSON.stringify({ fields: connDrafts[key] || {} }),
      });
      if (res.state) {
        setState(res.state);
        setConnDrafts((prev) => ({
          ...prev,
          [key]: { ...res.state.connections[key] },
        }));
      }
      setTestResults((prev) => ({
        ...prev,
        [key]: { ok: Boolean(res.ok), message: res.message },
      }));
      notify(res.message);
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [key]: { ok: false, message: err.message },
      }));
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const canSaveConnection = useCallback(
    (key) => {
      const draft = connDrafts[key] || {};
      if (key === "whatsappBusinessApi") {
        return Boolean(
          String(draft.phoneNumberId || "").trim() &&
            (String(draft.accessToken || "").trim() || draft.hasAccessToken) &&
            String(draft.verifyToken || "").trim()
        );
      }
      if (key === "openai") {
        return Boolean(
          (String(draft.apiKey || "").trim() || draft.hasApiKey) &&
            String(draft.model || "").trim()
        );
      }
      if (key === "googleCalendar") {
        return Boolean(
          String(draft.calendarId || "").trim() &&
            (String(draft.accessToken || "").trim() ||
              draft.hasAccessToken ||
              String(draft.webhookUrl || "").trim())
        );
      }
      if (key === "adsMeta") {
        return Boolean(
          String(draft.adAccountId || "").trim() &&
            (String(draft.accessToken || "").trim() || draft.hasAccessToken)
        );
      }
      if (key === "financeiroPix") {
        return Boolean(
          String(draft.pixKeyHint || "").trim() ||
            String(draft.endpointUrl || "").trim()
        );
      }
      return false;
    },
    [connDrafts]
  );

  const handleConnEnter = (e, key) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (canSaveConnection(key)) {
        handleSaveConnection(key, true);
      } else {
        notify("Preencha todos os campos obrigatórios antes de salvar.");
      }
    }
  };

  /* =========================================================================
     MÉTRICAS DERIVADAS
  ========================================================================= */
  const pendingApprovals = useMemo(
    () => (state?.approvals || []).filter((a) => a.status === "pendente"),
    [state?.approvals]
  );

  const cashSummary = useMemo(() => {
    const txs = state?.transactions || [];
    const entradas = txs
      .filter((t) => t.type === "entrada" && t.status === "confirmado")
      .reduce((acc, t) => acc + Number(t.amount || 0), 0);
    const saidas = txs
      .filter((t) => t.type === "saída" && t.status === "confirmado")
      .reduce((acc, t) => acc + Number(t.amount || 0), 0);
    const emCobranca = txs
      .filter((t) => t.type === "cobrança" && t.status !== "pago")
      .reduce((acc, t) => acc + Number(t.amount || 0), 0);
    const opening = Number(state?.morningCashCheck?.openingBalance || 0);
    return {
      entradas,
      saidas,
      emCobranca,
      saldoDia: opening + entradas - saidas,
      overdueCount: txs.filter((t) => t.type === "cobrança" && t.status !== "pago")
        .length,
    };
  }, [state?.transactions, state?.morningCashCheck?.openingBalance]);

  const connectedCount = useMemo(() => {
    if (!state?.connections) return 0;
    return Object.values(state.connections).filter((c) => c.connected).length;
  }, [state?.connections]);

  /* =========================================================================
     TELA DE LOGIN (PROTEÇÃO LGPD)
  ========================================================================= */
  if (!token) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-white p-7 shadow-2xl space-y-6">
          <div className="text-center space-y-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-amber-300 font-bold text-lg shadow">
              JC
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              Jancieli Conhaqui Advocacia
            </h1>
            <p className="text-xs text-slate-500">
              Central Jurídica • CRM, WhatsApp Business & Agentes de IA
            </p>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-medium text-amber-800">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Acesso restrito (LGPD) • Nada sai sem aprovação</span>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Endereço do Servidor (API / Webhook)
              </label>
              <div className="relative">
                <Server className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  value={apiUrl}
                  onChange={(e) => setApiUrl(e.target.value)}
                  placeholder="https://central-juridica-api.onrender.com"
                  className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2.5 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Senha da Dra. Jancieli
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Digite a senha de acesso"
                  autoFocus
                  className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2.5 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
              <p className="text-[11px] text-slate-400">
                Senha inicial padrão: <strong>jancieli2026</strong>
              </p>
            </div>

            {loginError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition cursor-pointer"
            >
              {loginLoading ? "Conectando..." : "Entrar na Central Jurídica"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  /* =========================================================================
     ESTADO DE CARREGAMENTO INICIAL / ERRO DE SERVIDOR
  ========================================================================= */
  if (!state) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-6 text-center space-y-4 shadow-sm">
          <RefreshCw
            className={`h-7 w-7 mx-auto text-slate-700 ${
              syncing ? "animate-spin" : ""
            }`}
          />
          <h2 className="text-base font-bold text-slate-900">
            Conectando à Central Jurídica...
          </h2>
          {serverError && (
            <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl p-3">
              {serverError}
            </p>
          )}
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={() => fetchServerState(false)}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Tentar Novamente
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Trocar Servidor / Sair
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navItems = [
    { id: "painel", label: "Painel Principal", icon: LayoutDashboard },
    { id: "crm", label: "CRM & Atendimento", icon: MessageSquare },
    { id: "agentes", label: "Agentes de IA", icon: Bot },
    { id: "marketing", label: "Marketing", icon: Megaphone },
    { id: "financeiro", label: "Financeiro & Caixa", icon: Wallet },
    { id: "rotinas", label: "Rotinas & Aprovações", icon: CheckCircle2 },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Aviso flutuante */}
      {toastMessage && (
        <div className="fixed bottom-4 right-4 z-50 max-w-md rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm text-white shadow-xl flex items-center gap-2.5">
          <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Cabeçalho */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-amber-300 font-semibold shadow-sm shrink-0">
                JC
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate">
                    {state.firmName}
                  </h1>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                      state.strictApprovalMode
                        ? "bg-amber-50 border-amber-200 text-amber-800"
                        : "bg-sky-50 border-sky-200 text-sky-800"
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {state.strictApprovalMode
                      ? "Nada sai sem sua aprovação"
                      : "Modo Flex: envios diretos"}
                  </span>
                </div>
                <p className="text-xs text-slate-500 truncate">
                  {state.lawyerName} • API conectada em {apiUrl}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fetchServerState(false)}
                title="Sincronizar com o servidor agora"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`}
                />
                <span className="hidden sm:inline">Sincronizar</span>
              </button>

              <button
                type="button"
                onClick={() => setShowConnectModal(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-medium text-slate-800 hover:bg-slate-50 transition cursor-pointer"
              >
                <Link2 className="h-4 w-4 text-indigo-600" />
                <span>Vincular Contas ({connectedCount}/5)</span>
              </button>

              <button
                type="button"
                onClick={handleToggleStrictMode}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs sm:text-sm font-medium border transition cursor-pointer ${
                  state.strictApprovalMode
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-amber-50 border-amber-200 text-amber-800"
                }`}
              >
                <ShieldCheck className="h-4 w-4" />
                <span>
                  {state.strictApprovalMode
                    ? "Aprovação: ON"
                    : "Aprovação: Flex"}
                </span>
              </button>

              <button
                type="button"
                onClick={handleLogout}
                title="Sair com segurança"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>

          {serverError && (
            <div className="mb-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 flex items-center justify-between gap-2">
              <span>Atenção: {serverError}</span>
              <button
                type="button"
                onClick={() => fetchServerState(false)}
                className="underline font-semibold cursor-pointer"
              >
                Reconectar
              </button>
            </div>
          )}

          {/* Navegação por abas */}
          <nav
            aria-label="Navegação principal"
            className="flex gap-1.5 overflow-x-auto pb-2.5 pt-1"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const badgeCount =
                item.id === "rotinas" ? pendingApprovals.length : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs sm:text-sm font-medium transition cursor-pointer ${
                    isActive
                      ? "bg-slate-900 text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                  {badgeCount > 0 && (
                    <span
                      className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                        isActive
                          ? "bg-amber-400 text-slate-950"
                          : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Conteúdo principal */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* ===================================================================
            1. PAINEL PRINCIPAL
        =================================================================== */}
        {activeTab === "painel" && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-700">
                    <Sun className="h-4 w-4 text-amber-500" />
                    <span>
                      Resumo da Manhã • Assistente Pessoal (Automático às{" "}
                      {String(state.settings?.morningBriefHour ?? 8).padStart(
                        2,
                        "0"
                      )}
                      h)
                    </span>
                  </div>
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                    {state.lawyerName} — Central Operacional Integrada
                  </h2>
                  <p className="text-sm text-slate-600">
                    {state.strictApprovalMode
                      ? "Todos os 6 agentes conectados ao servidor. Qualquer envio externo só sai após a sua aprovação."
                      : "Modo Flex ativo: respostas, agendamentos e cobranças estão configurados para envio direto."}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyAction === "morning-brief"}
                    onClick={handleSendMorningBrief}
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition cursor-pointer"
                  >
                    <Send className="h-4 w-4" />
                    <span>
                      {busyAction === "morning-brief"
                        ? "Gerando..."
                        : "Resumo da Manhã no WhatsApp"}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={busyAction === "morning-cash"}
                    onClick={handleMorningCashCheck}
                    className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-medium border transition cursor-pointer ${
                      state.morningCashCheck?.done
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100"
                    }`}
                  >
                    <Wallet className="h-4 w-4" />
                    <span>
                      {state.morningCashCheck?.done
                        ? `Caixa Conferido (${
                            state.morningCashCheck.checkedAt || "Hoje"
                          })`
                        : "Conferir Caixa & Atrasos"}
                    </span>
                  </button>
                </div>
              </div>

              {morningBriefPreview && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-900">
                      Prévia do Resumo da Manhã gerado pelo Assistente Pessoal:
                    </span>
                    <button
                      type="button"
                      onClick={() => setMorningBriefPreview("")}
                      className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Ocultar
                    </button>
                  </div>
                  <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800">
                    {morningBriefPreview}
                  </pre>
                </div>
              )}

              {/* KPIs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-amber-900">
                    <span>Para Aprovar</span>
                    <Clock className="h-4 w-4 text-amber-600" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-slate-900">
                      {pendingApprovals.length}
                    </span>
                    <span className="text-xs text-slate-600">pendentes</span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">
                    Aguardando sua aprovação para disparo real.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                    <span>Caixa do Dia (Saldo)</span>
                    <Wallet className="h-4 w-4 text-emerald-600" />
                  </div>
                  <div className="mt-2">
                    <span className="text-2xl font-bold text-slate-900">
                      {formatBRL(cashSummary.saldoDia)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">
                    Entradas: {formatBRL(cashSummary.entradas)} • Atrasos:{" "}
                    {cashSummary.overdueCount}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                    <span>CRM & Atendimento</span>
                    <UserCheck className="h-4 w-4 text-indigo-600" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-slate-900">
                      {state.clients.length}
                    </span>
                    <span className="text-xs text-slate-600">contatos</span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">
                    SDR + Atendimento com histórico na tela.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                    <span>Marketing & Conteúdo</span>
                    <TrendingUp className="h-4 w-4 text-purple-600" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-slate-900">
                      {state.campaigns.length + state.carousels.length}
                    </span>
                    <span className="rounded-full bg-purple-50 px-2 py-0.5 text-xs font-semibold text-purple-700">
                      Ética OAB
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">
                    {state.campaigns.length} anúncios • {state.carousels.length}{" "}
                    carrosséis
                  </p>
                </div>
              </div>
            </section>

            {/* Fila de Aprovação + O Que Andou / Rotinas */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    O Que Tem Para Aprovar ({pendingApprovals.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Ao aprovar, o servidor executa o envio no WhatsApp, cria o
                    evento na agenda ou pausa o anúncio caro no Meta Ads.
                  </p>
                </div>

                {pendingApprovals.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-6 text-center">
                    <Clock className="h-7 w-7 text-slate-400 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-800">
                      Nenhum item aguardando aprovação no momento
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Mensagens do WhatsApp, agendamentos do SDR, cobranças,
                      cortes de anúncios e carrosséis aparecerão aqui antes de
                      sair.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {pendingApprovals.map((item) => {
                      const isEditing = editingApprovalId === item.id;
                      const isBusy = busyAction === item.id;
                      return (
                        <div
                          key={item.id}
                          className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-xs font-medium text-indigo-800">
                              {item.category}
                            </span>
                            <span className="text-xs text-slate-500">
                              {item.agent} • {item.createdAt}
                            </span>
                          </div>

                          <div>
                            <h4 className="text-sm font-bold text-slate-900">
                              {item.title}
                            </h4>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Destino/Origem: {item.targetContact}
                            </p>
                          </div>

                          {isEditing ? (
                            <div className="space-y-2">
                              <label className="block text-xs font-medium text-slate-700">
                                Editar texto antes de aprovar e disparar:
                              </label>
                              <textarea
                                rows={4}
                                value={editingApprovalText}
                                onChange={(e) =>
                                  setEditingApprovalText(e.target.value)
                                }
                                className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs sm:text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                              />
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    handleApproveItem(
                                      item.id,
                                      editingApprovalText
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Salvar & Aprovar</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingApprovalId(null);
                                    setEditingApprovalText("");
                                  }}
                                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="rounded-lg bg-white border border-slate-200/80 p-3 text-xs sm:text-sm text-slate-700 whitespace-pre-wrap">
                                {item.proposedAction}
                              </div>
                              {item.payloadSummary && (
                                <p className="text-[11px] text-slate-500">
                                  {item.payloadSummary}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleApproveItem(item.id)}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 transition cursor-pointer"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>
                                    {isBusy ? "Executando..." : "Aprovar"}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setEditingApprovalId(item.id);
                                    setEditingApprovalText(item.proposedAction);
                                  }}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                  <span>Editar</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleRejectItem(item.id)}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100 transition cursor-pointer"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  <span>Rejeitar</span>
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <div className="lg:col-span-5 space-y-6">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                  <h3 className="text-base font-bold text-slate-900">
                    O Que Andou
                  </h3>
                  {state.activityLog.length === 0 ? (
                    <p className="text-xs text-slate-500 rounded-xl border border-slate-100 bg-slate-50 p-4">
                      Nenhuma movimentação registrada ainda.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {state.activityLog.map((entry) => (
                        <div
                          key={entry.id}
                          className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs text-slate-700 flex gap-2.5"
                        >
                          <span className="font-semibold text-slate-900 shrink-0">
                            {entry.time}
                          </span>
                          <span>{entry.text}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-slate-900">
                      Rotinas do Dia
                    </h3>
                    <span className="text-xs text-slate-500">
                      {state.routines.filter((r) => r.done).length}/
                      {state.routines.length} concluídas
                    </span>
                  </div>
                  {state.routines.length === 0 ? (
                    <p className="text-xs text-slate-500 rounded-xl border border-slate-100 bg-slate-50 p-4">
                      Nenhuma rotina cadastrada ainda. Adicione na aba Rotinas &
                      Aprovações.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {state.routines.map((rot) => (
                        <button
                          key={rot.id}
                          type="button"
                          onClick={() => handleToggleRoutine(rot)}
                          className={`w-full text-left rounded-xl border p-3 transition flex items-start gap-3 cursor-pointer ${
                            rot.done
                              ? "border-emerald-200 bg-emerald-50/50 text-slate-500"
                              : "border-slate-200 bg-white hover:bg-slate-50 text-slate-800"
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-4 w-4 items-center justify-center rounded border shrink-0 ${
                              rot.done
                                ? "border-emerald-600 bg-emerald-600 text-white"
                                : "border-slate-300 bg-white"
                            }`}
                          >
                            {rot.done && <Check className="h-3 w-3" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-xs font-semibold ${
                                  rot.done ? "line-through" : ""
                                }`}
                              >
                                {rot.title}
                              </span>
                              <span className="text-[11px] text-slate-400 shrink-0">
                                {rot.time}
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-500">
                              {rot.owner}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================
            2. CRM & ATENDIMENTO (SDR + HISTÓRICO COMPLETO + PÓS-VENDA)
        =================================================================== */}
        {activeTab === "crm" && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    SDR de IA: Qualificação & Agendamento na Agenda
                  </h2>
                  <p className="text-xs text-slate-500">
                    Leads do WhatsApp entram automaticamente via webhook; aqui
                    você também pode cadastrar manualmente (deixe o horário
                    vazio para o SDR consultar a agenda).
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyAction === "pos-venda"}
                  onClick={handleRunPosVenda}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>
                    {busyAction === "pos-venda"
                      ? "Analisando..."
                      : `Rodar Pós-Venda IA (${state.settings?.postSaleDays || 5}d)`}
                  </span>
                </button>
              </div>

              <form
                onSubmit={handleRegisterLead}
                className="grid grid-cols-1 md:grid-cols-12 gap-2.5"
              >
                <input
                  type="text"
                  placeholder="Nome do lead/cliente"
                  value={sdrLeadName}
                  onChange={(e) => setSdrLeadName(e.target.value)}
                  className="md:col-span-2 rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="WhatsApp (5541...)"
                  value={sdrLeadPhone}
                  onChange={(e) => setSdrLeadPhone(e.target.value)}
                  className="md:col-span-2 rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-slate-900 focus:outline-none"
                />
                <select
                  value={sdrLeadArea}
                  onChange={(e) => setSdrLeadArea(e.target.value)}
                  className="md:col-span-2 rounded-xl border border-slate-300 px-3 py-2.5 text-sm bg-white focus:border-slate-900 focus:outline-none"
                >
                  <option>Direito Trabalhista</option>
                  <option>Direito Cível / Contratos</option>
                  <option>Direito de Família</option>
                  <option>Direito Previdenciário</option>
                  <option>Outro</option>
                </select>
                <input
                  type="text"
                  placeholder="Anúncio / origem"
                  value={sdrLeadAdSource}
                  onChange={(e) => setSdrLeadAdSource(e.target.value)}
                  className="md:col-span-2 rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Resumo do caso"
                  value={sdrLeadSummary}
                  onChange={(e) => setSdrLeadSummary(e.target.value)}
                  className="md:col-span-2 rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Horário (opcional)"
                  value={sdrLeadSlot}
                  onChange={(e) => setSdrLeadSlot(e.target.value)}
                  className="md:col-span-1 rounded-xl border border-slate-300 px-2.5 py-2.5 text-sm focus:border-slate-900 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busyAction === "sdr-lead"}
                  className="md:col-span-1 inline-flex items-center justify-center gap-1 rounded-xl bg-slate-900 px-3 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Salvar</span>
                </button>
              </form>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
                <h3 className="text-sm font-bold text-slate-900 px-1">
                  Contatos & CRM ({state.clients.length})
                </h3>
                {state.clients.length === 0 ? (
                  <p className="text-xs text-slate-500 p-3">
                    Nenhum contato registrado ainda. Quando alguém chamar no
                    WhatsApp Business, o contato aparecerá aqui automaticamente.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                    {state.clients.map((client) => {
                      const active = selectedClient?.id === client.id;
                      return (
                        <button
                          key={client.id}
                          type="button"
                          onClick={() => setSelectedClientId(client.id)}
                          className={`w-full text-left rounded-xl border p-3 transition cursor-pointer ${
                            active
                              ? "border-slate-900 bg-slate-900 text-white"
                              : "border-slate-200 bg-white hover:bg-slate-50 text-slate-900"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold truncate">
                              {client.name}
                            </span>
                            <span
                              className={`text-[11px] rounded-full px-2 py-0.5 shrink-0 ${
                                active
                                  ? "bg-white/15 text-white"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {client.area}
                            </span>
                          </div>
                          <p
                            className={`text-xs mt-1 truncate ${
                              active ? "text-slate-300" : "text-slate-500"
                            }`}
                          >
                            {client.stage}
                          </p>
                          <p
                            className={`text-[11px] mt-1 truncate ${
                              active ? "text-amber-200" : "text-indigo-700"
                            }`}
                          >
                            Origem: {client.adSource || "WhatsApp"}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between space-y-4">
                {!selectedClient ? (
                  <p className="text-sm text-slate-500 py-10 text-center">
                    Selecione ou cadastre um contato para ver o histórico
                    completo na tela e responder com apoio da IA.
                  </p>
                ) : (
                  <>
                    <div className="border-b border-slate-100 pb-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold text-slate-900">
                            {selectedClient.name} • {selectedClient.phone}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Área: {selectedClient.area} • Origem:{" "}
                            {selectedClient.adSource}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-medium text-amber-800">
                            <Calendar className="h-3.5 w-3.5" />
                            <span>{selectedClient.proposedSlot}</span>
                          </span>

                          {confirmDeleteClientId !== selectedClient.id ? (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDeleteClientId(selectedClient.id)
                              }
                              title="Excluir este contato do CRM"
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Excluir</span>
                            </button>
                          ) : (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={
                                  busyAction ===
                                  `del-client-${selectedClient.id}`
                                }
                                onClick={() =>
                                  handleDeleteClient(selectedClient.id)
                                }
                                className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                              >
                                Confirmar Exclusão
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteClientId("")}
                                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      <form
                        onSubmit={handleUpdateClientStage}
                        className="flex flex-wrap items-center gap-2 bg-slate-50 rounded-xl p-2.5 border border-slate-200/70"
                      >
                        <select
                          value={clientStageInput}
                          onChange={(e) => setClientStageInput(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                        >
                          <option>Novo Lead • Aguardando Aprovação</option>
                          <option>Qualificado • Agenda Proposta</option>
                          <option>Reunião Confirmada</option>
                          <option>Contrato Fechado • Cliente Ativo</option>
                          <option>Pós-Venda</option>
                        </select>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Valor do contrato (R$)"
                          value={clientDealValueInput}
                          onChange={(e) =>
                            setClientDealValueInput(e.target.value)
                          }
                          className="w-40 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={busyAction === "client-stage"}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                        >
                          Atualizar Funil
                        </button>
                      </form>
                    </div>

                    {/* Histórico completo do cliente na tela */}
                    <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                      {selectedClient.history.map((msg) => (
                        <div
                          key={msg.id}
                          className={`rounded-xl p-3 text-xs sm:text-sm ${
                            msg.sender === "lead" || msg.sender === "cliente"
                              ? "bg-slate-100 text-slate-900"
                              : "bg-indigo-50/80 border border-indigo-100 text-slate-800"
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                            <span className="font-semibold uppercase">
                              {msg.sender}
                            </span>
                            <span>{msg.time}</span>
                          </div>
                          <p className="whitespace-pre-wrap">{msg.text}</p>
                        </div>
                      ))}
                    </div>

                    {/* Resposta na Hora com apoio do Atendimento IA */}
                    <form
                      onSubmit={handleSendClientReply}
                      className="pt-3 border-t border-slate-100 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-slate-700">
                          Resposta na Hora (com histórico completo na tela)
                        </label>
                        <button
                          type="button"
                          disabled={busyAction === "ai-reply"}
                          onClick={handleGenerateAiReply}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 border border-indigo-200 px-2.5 py-1 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>
                            {busyAction === "ai-reply"
                              ? "Escrevendo..."
                              : "Gerar com Atendimento IA"}
                          </span>
                        </button>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <textarea
                          rows={2}
                          value={replyDraftInput}
                          onChange={(e) => setReplyDraftInput(e.target.value)}
                          placeholder="Escreva ou clique em 'Gerar com Atendimento IA'..."
                          className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-slate-900 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={busyAction === "send-reply"}
                          className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer shrink-0"
                        >
                          <Send className="h-4 w-4" />
                          <span>
                            {state.strictApprovalMode
                              ? "Enviar p/ Aprovação"
                              : "Enviar Agora"}
                          </span>
                        </button>
                      </div>
                    </form>
                  </>
                )}
              </section>
            </div>
          </div>
        )}

        {/* ===================================================================
            3. AGENTES DE IA (REGRAS + TREINAMENTO DO CLAUDE & PARÂMETROS)
        =================================================================== */}
        {activeTab === "agentes" && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Os 6 Agentes de IA da {state.firmName}
                </h2>
                <p className="text-xs text-slate-500">
                  Edite as diretrizes de cada agente; o servidor aplica essas
                  regras em tempo real nos atendimentos, anúncios, carrosséis e
                  cobranças.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {state.agents.map((ag) => {
                  const isEditing = editingAgentId === ag.id;
                  return (
                    <div
                      key={ag.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-slate-900">
                          {ag.name}
                        </h3>
                        <button
                          type="button"
                          onClick={() => handleToggleAgent(ag)}
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold cursor-pointer ${
                            ag.active
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {ag.active ? "Ativo" : "Pausado"}
                        </button>
                      </div>
                      <p className="text-xs text-slate-600">{ag.role}</p>

                      {isEditing ? (
                        <div className="space-y-2">
                          <textarea
                            rows={3}
                            value={editingAgentRule}
                            onChange={(e) =>
                              setEditingAgentRule(e.target.value)
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white p-2 text-xs focus:border-slate-900 focus:outline-none"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleSaveAgentRule(ag.id)}
                              className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                            >
                              Salvar Regra
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingAgentId(null)}
                              className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs text-slate-700 cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-lg bg-white border border-slate-200 p-2.5 text-xs text-slate-700 flex items-start justify-between gap-2">
                          <div>
                            <span className="font-semibold text-slate-900">
                              Regra:{" "}
                            </span>
                            {ag.rule}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingAgentId(ag.id);
                              setEditingAgentRule(ag.rule);
                            }}
                            className="text-indigo-600 hover:text-indigo-800 shrink-0 cursor-pointer"
                            title="Editar regra do agente"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Treinamento do Escritório (Instruções do Claude) & Parâmetros */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <Sliders className="h-4 w-4 text-slate-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  Treinamento do Escritório (Instruções do Claude) & Parâmetros
                </h3>
              </div>
              <form onSubmit={handleSaveSettings} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Treinamento & Estilo do Escritório (cole aqui as instruções,
                    tom de voz e regras jurídicas que você já usa no seu Claude)
                  </label>
                  <textarea
                    rows={4}
                    value={trainingPromptInput}
                    onChange={(e) => setTrainingPromptInput(e.target.value)}
                    placeholder="Ex.: Atendemos Direito Trabalhista e Previdenciário com linguagem acolhedora, clara e sem juridiquês excessivo. Sempre perguntar se houve registro em carteira..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Hora do Resumo da Manhã & Conferência de Caixa (0-23h)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="23"
                      value={morningHourInput}
                      onChange={(e) => setMorningHourInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Limite de Custo p/ Corte de Anúncio Caro (R$)
                    </label>
                    <input
                      type="number"
                      min="50"
                      step="10"
                      value={maxCostInput}
                      onChange={(e) => setMaxCostInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    Salvar Treinamento & Parâmetros
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}

        {/* ===================================================================
            4. MARKETING (GESTOR DE TRÁFEGO + SOCIAL MEDIA IA)
        =================================================================== */}
        {activeTab === "marketing" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    Gestor de Tráfego IA: Vendas x Anúncios
                  </h2>
                  <p className="text-xs text-slate-500">
                    Cruza cada contrato fechado com o anúncio de origem e propõe
                    cortar anúncios caros acima de{" "}
                    {formatBRL(state.settings?.maxCostPerContract || 500)}.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyAction === "sync-ads"}
                  onClick={handleSyncMetaAds}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      busyAction === "sync-ads" ? "animate-spin" : ""
                    }`}
                  />
                  <span>Sincronizar Meta Ads & Cruzar</span>
                </button>
              </div>

              <form
                onSubmit={handleAddCampaign}
                className="grid grid-cols-1 sm:grid-cols-6 gap-2"
              >
                <input
                  type="text"
                  placeholder="Nome do anúncio"
                  value={campaignName}
                  onChange={(e) => setCampaignName(e.target.value)}
                  className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Ad ID Meta (opc.)"
                  value={campaignExternalId}
                  onChange={(e) => setCampaignExternalId(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Gasto R$"
                  value={campaignSpend}
                  onChange={(e) => setCampaignSpend(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="number"
                  placeholder="Leads"
                  value={campaignLeads}
                  onChange={(e) => setCampaignLeads(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="number"
                  placeholder="Contratos"
                  value={campaignClosedDeals}
                  onChange={(e) => setCampaignClosedDeals(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Receita gerada (R$)"
                  value={campaignRevenue}
                  onChange={(e) => setCampaignRevenue(e.target.value)}
                  className="sm:col-span-4 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busyAction === "add-cmp"}
                  className="sm:col-span-2 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  Registrar & Analisar
                </button>
              </form>

              {state.campaigns.length === 0 ? (
                <p className="text-xs text-slate-500 rounded-xl border border-slate-100 bg-slate-50 p-4">
                  Nenhuma campanha registrada ainda. Clique em "Sincronizar Meta
                  Ads" após vincular a conta ou registre um anúncio acima.
                </p>
              ) : (
                <div className="space-y-3">
                  {state.campaigns.map((cmp) => {
                    const cpl =
                      cmp.leads > 0 ? cmp.spend / cmp.leads : cmp.spend;
                    return (
                      <div
                        key={cmp.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            {cmp.adName}
                          </span>
                          <span className="rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                            {cmp.status}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1">
                          <div className="rounded-lg bg-white p-2 border border-slate-200/70">
                            <span className="text-slate-500 block">
                              Investido
                            </span>
                            <strong className="text-slate-900">
                              {formatBRL(cmp.spend)}
                            </strong>
                          </div>
                          <div className="rounded-lg bg-white p-2 border border-slate-200/70">
                            <span className="text-slate-500 block">
                              Leads / CPL
                            </span>
                            <strong className="text-slate-900">
                              {cmp.leads} ({formatBRL(cpl)})
                            </strong>
                          </div>
                          <div className="rounded-lg bg-white p-2 border border-slate-200/70">
                            <span className="text-slate-500 block">
                              Contratos
                            </span>
                            <strong className="text-emerald-700">
                              {cmp.closedDeals}
                            </strong>
                          </div>
                          <div className="rounded-lg bg-white p-2 border border-slate-200/70">
                            <span className="text-slate-500 block">
                              Receita
                            </span>
                            <strong className="text-emerald-700">
                              {formatBRL(cmp.revenueGenerated || 0)}
                            </strong>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Social Media IA */}
            <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Social Media IA: Carrosséis (Ética OAB)
                </h2>
                <p className="text-xs text-slate-500">
                  Gera o roteiro completo de 6 slides + legenda dentro do
                  Provimento 205/2021 da OAB e envia para sua aprovação.
                </p>
              </div>

              <form onSubmit={handleGenerateCarousel} className="space-y-2.5">
                <input
                  type="text"
                  placeholder="Tema do carrossel (ex.: Direitos na demissão sem justa causa)"
                  value={carouselTopic}
                  onChange={(e) => setCarouselTopic(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
                <select
                  value={carouselArea}
                  onChange={(e) => setCarouselArea(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm bg-white focus:border-slate-900 focus:outline-none"
                >
                  <option>Direito Trabalhista</option>
                  <option>Direito de Família</option>
                  <option>Direito Previdenciário</option>
                  <option>Direito Cível / Contratos</option>
                </select>
                <input
                  type="text"
                  placeholder="Observações específicas para a IA (opcional)"
                  value={carouselNotes}
                  onChange={(e) => setCarouselNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busyAction === "gen-carousel"}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>
                    {busyAction === "gen-carousel"
                      ? "Criando 6 slides com IA..."
                      : "Gerar Carrossel com Social Media IA"}
                  </span>
                </button>
              </form>

              {state.carousels.length === 0 ? (
                <p className="text-xs text-slate-500 rounded-xl border border-slate-100 bg-slate-50 p-4">
                  Nenhum carrossel gerado ainda.
                </p>
              ) : (
                <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
                  {state.carousels.map((car) => (
                    <div
                      key={car.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {car.title}
                        </span>
                        <span className="text-xs font-medium text-indigo-700 shrink-0">
                          {car.slidesCount} slides
                        </span>
                      </div>
                      {Array.isArray(car.slides) && car.slides.length > 0 ? (
                        <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                          {car.slides.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-slate-600">{car.summary}</p>
                      )}
                      {car.caption && (
                        <p className="text-[11px] text-slate-500 bg-white rounded-lg p-2 border border-slate-200/70">
                          <strong>Legenda:</strong> {car.caption}
                        </p>
                      )}
                      <span className="inline-block text-[11px] font-semibold text-slate-700">
                        Status: {car.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ===================================================================
            5. FINANCEIRO & CAIXA
        =================================================================== */}
        {activeTab === "financeiro" && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Financeiro IA: Caixa do Dia & Cobrança de Atrasados
                </h2>
                <p className="text-xs text-slate-500">
                  Todo dia de manhã o servidor confere o caixa e enfileira
                  cobranças de parcelas vencidas para sua aprovação antes do
                  envio no WhatsApp.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  step="0.01"
                  value={openingBalanceInput}
                  onChange={(e) => setOpeningBalanceInput(e.target.value)}
                  placeholder="Saldo inicial (R$)"
                  className="w-36 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busyAction === "morning-cash"}
                  onClick={handleMorningCashCheck}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold cursor-pointer ${
                    state.morningCashCheck?.done
                      ? "bg-emerald-100 text-emerald-900"
                      : "bg-slate-900 text-white hover:bg-slate-800"
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Conferir Caixa & Gerar Cobranças</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <span className="text-xs text-slate-500">
                  Saldo do Caixa do Dia
                </span>
                <div className="text-2xl font-bold text-slate-900 mt-1">
                  {formatBRL(cashSummary.saldoDia)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <span className="text-xs text-slate-500">
                  Entradas Confirmadas
                </span>
                <div className="text-2xl font-bold text-emerald-700 mt-1">
                  {formatBRL(cashSummary.entradas)}
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                <span className="text-xs text-amber-900">
                  Em Cobrança / Atraso ({cashSummary.overdueCount})
                </span>
                <div className="text-2xl font-bold text-amber-900 mt-1">
                  {formatBRL(cashSummary.emCobranca)}
                </div>
              </div>
            </div>

            <form
              onSubmit={handleAddTransaction}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2.5"
            >
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value)}
                className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2.5 text-xs sm:text-sm bg-white focus:border-slate-900 focus:outline-none"
              >
                <option value="entrada">Entrada</option>
                <option value="saída">Saída</option>
                <option value="cobrança">Cobrança (Atraso)</option>
              </select>
              <input
                type="text"
                placeholder="Cliente"
                value={txClient}
                onChange={(e) => setTxClient(e.target.value)}
                className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2.5 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
              />
              <input
                type="text"
                placeholder="WhatsApp (5541...)"
                value={txPhone}
                onChange={(e) => setTxPhone(e.target.value)}
                className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2.5 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
              />
              <input
                type="text"
                placeholder="Descrição / parcela"
                value={txDescription}
                onChange={(e) => setTxDescription(e.target.value)}
                className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2.5 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
              />
              <input
                type="number"
                step="0.01"
                placeholder="Valor R$"
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                className="sm:col-span-1 rounded-xl border border-slate-300 px-2.5 py-2.5 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
              />
              <input
                type="date"
                value={txDueDate}
                onChange={(e) => setTxDueDate(e.target.value)}
                className="sm:col-span-2 rounded-xl border border-slate-300 px-2.5 py-2.5 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busyAction === "add-tx"}
                className="sm:col-span-1 rounded-xl bg-slate-900 px-3 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                Lançar
              </button>
            </form>

            {state.transactions.length === 0 ? (
              <p className="text-xs text-slate-500 rounded-xl border border-slate-100 bg-slate-50 p-4">
                Nenhum lançamento financeiro registrado ainda.
              </p>
            ) : (
              <div className="space-y-2.5">
                {state.transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5 text-xs sm:text-sm"
                  >
                    <div>
                      <span className="font-bold text-slate-900">
                        {tx.client}
                      </span>
                      <span className="text-slate-500">
                        {" "}
                        • {tx.description} ({tx.type})
                        {tx.dueDate ? ` • Venc.: ${tx.dueDate}` : ""}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        {tx.status}
                      </span>
                      <span className="font-bold text-slate-900">
                        {formatBRL(tx.amount)}
                      </span>
                      {tx.type === "cobrança" && tx.status !== "pago" && (
                        <button
                          type="button"
                          onClick={() => handleMarkTxPaid(tx.id)}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                        >
                          Dar Baixa
                        </button>
                      )}
                      {confirmDeleteTxId !== tx.id ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTxId(tx.id)}
                          title="Excluir lançamento"
                          className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busyAction === `del-tx-${tx.id}`}
                            onClick={() => handleDeleteTransaction(tx.id)}
                            className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 cursor-pointer"
                          >
                            Excluir
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTxId("")}
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700 cursor-pointer"
                          >
                            Não
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* ===================================================================
            6. ROTINAS & APROVAÇÕES
        =================================================================== */}
        {activeTab === "rotinas" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Histórico & Fila de Aprovações ({pendingApprovals.length}{" "}
                    pendentes)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Nada sai sem a aprovação da Dra. Jancieli.
                  </p>
                </div>

                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReset(true);
                      setResetPasswordInput("");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Limpar Dados</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="password"
                      placeholder="Senha da Dra. Jancieli"
                      value={resetPasswordInput}
                      onChange={(e) => setResetPasswordInput(e.target.value)}
                      className="w-40 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs focus:border-rose-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={busyAction === "reset"}
                      onClick={handleResetBase}
                      className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                    >
                      Confirmar Limpeza
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmReset(false);
                        setResetPasswordInput("");
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>

              {state.approvals.length === 0 ? (
                <p className="text-xs text-slate-500 rounded-xl border border-slate-100 bg-slate-50 p-4">
                  Nenhuma solicitação registrada ainda.
                </p>
              ) : (
                <div className="space-y-3">
                  {state.approvals.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200 p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-indigo-700">
                          {item.category} • {item.agent}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            item.status === "pendente"
                              ? "bg-amber-100 text-amber-900"
                              : item.status === "aprovado"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-700 whitespace-pre-wrap">
                        {item.proposedAction}
                      </p>
                      {item.executionSummary && (
                        <p className="text-[11px] text-emerald-700 font-medium">
                          Execução: {item.executionSummary}
                        </p>
                      )}
                      {item.status === "pendente" && (
                        <div className="flex gap-2 pt-1">
                          <button
                            type="button"
                            disabled={busyAction === item.id}
                            onClick={() => handleApproveItem(item.id)}
                            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            Aprovar
                          </button>
                          <button
                            type="button"
                            disabled={busyAction === item.id}
                            onClick={() => handleRejectItem(item.id)}
                            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            Rejeitar
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Rotinas Diárias do Escritório
                </h2>
                <p className="text-xs text-slate-500">
                  Aparecem automaticamente no Resumo da Manhã do Assistente
                  Pessoal.
                </p>
              </div>

              <form onSubmit={handleAddRoutine} className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Horário (09:00)"
                    value={routineTime}
                    onChange={(e) => setRoutineTime(e.target.value)}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                  />
                  <select
                    value={routineOwner}
                    onChange={(e) => setRoutineOwner(e.target.value)}
                    className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm bg-white focus:border-slate-900 focus:outline-none"
                  >
                    <option>Assistente Pessoal</option>
                    <option>Financeiro IA</option>
                    <option>SDR + Marketing IA</option>
                    <option>Atendimento & Pós-Venda IA</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Descrição da rotina"
                    value={routineTitle}
                    onChange={(e) => setRoutineTitle(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer shrink-0"
                  >
                    Adicionar
                  </button>
                </div>
              </form>

              {state.routines.length === 0 ? (
                <p className="text-xs text-slate-500 rounded-xl border border-slate-100 bg-slate-50 p-4">
                  Nenhuma rotina cadastrada ainda.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {state.routines.map((rot) => (
                    <div
                      key={rot.id}
                      className={`rounded-xl border p-3.5 flex items-start gap-3 ${
                        rot.done
                          ? "border-emerald-200 bg-emerald-50/50 text-slate-500"
                          : "border-slate-200 bg-white text-slate-900"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleRoutine(rot)}
                        className={`mt-0.5 flex h-4 w-4 items-center justify-center rounded border shrink-0 cursor-pointer ${
                          rot.done
                            ? "border-emerald-600 bg-emerald-600 text-white"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        {rot.done && <Check className="h-3 w-3" />}
                      </button>
                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between gap-2">
                          <span
                            className={`text-xs sm:text-sm font-semibold ${
                              rot.done ? "line-through" : ""
                            }`}
                          >
                            {rot.title}
                          </span>
                          <span className="text-xs text-slate-400 shrink-0">
                            {rot.time}
                          </span>
                        </div>
                        <span className="text-xs text-slate-500">
                          {rot.owner}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteRoutine(rot.id)}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Excluir rotina"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* =====================================================================
          MODAL: VINCULAR CONTAS REAIS (COMPLETO + TESTE REAL DE CONEXÃO)
      ===================================================================== */}
      {showConnectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <div className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4 my-8">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Vincular Contas Reais — {state.firmName}
                </h2>
                <p className="text-xs text-slate-500">
                  As credenciais são salvas direto no seu servidor (server.js).
                  Use "Testar Conexão" para validar antes de salvar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowConnectModal(false)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Fechar
              </button>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600">
              <strong>URL do Webhook para colar na Meta:</strong>{" "}
              <code className="bg-white px-2 py-0.5 rounded border border-slate-200 text-slate-900">
                {apiUrl}/webhook/whatsapp
              </code>
            </div>

            <div className="space-y-3 max-h-[65vh] overflow-y-auto pr-1">
              {/* 1. WhatsApp Business + Meta Cloud API */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      1. WhatsApp Business + Meta Cloud API
                    </div>
                    <div className="text-xs text-slate-500">
                      Status: {state.connections.whatsappBusinessApi?.lastSync}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={
                        !canSaveConnection("whatsappBusinessApi") ||
                        busyAction === "test-whatsappBusinessApi"
                      }
                      onClick={() =>
                        handleTestConnection("whatsappBusinessApi")
                      }
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {busyAction === "test-whatsappBusinessApi"
                        ? "Testando..."
                        : "Testar Conexão"}
                    </button>
                    <button
                      type="button"
                      disabled={
                        !canSaveConnection("whatsappBusinessApi") ||
                        busyAction === "conn-whatsappBusinessApi"
                      }
                      onClick={() =>
                        handleSaveConnection("whatsappBusinessApi", true)
                      }
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                        state.connections.whatsappBusinessApi?.connected
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-900 text-white"
                      }`}
                    >
                      Salvar
                    </button>
                    {state.connections.whatsappBusinessApi?.connected && (
                      <button
                        type="button"
                        onClick={() =>
                          handleSaveConnection("whatsappBusinessApi", false)
                        }
                        className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                      >
                        Desvincular
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Phone Number ID (Meta) *"
                    value={connDrafts.whatsappBusinessApi?.phoneNumberId || ""}
                    onChange={(e) =>
                      updateConnDraft(
                        "whatsappBusinessApi",
                        "phoneNumberId",
                        e.target.value
                      )
                    }
                    onKeyDown={(e) => handleConnEnter(e, "whatsappBusinessApi")}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                  />
                  <input
                    type="password"
                    placeholder="Access Token Permanente da Meta *"
                    value={connDrafts.whatsappBusinessApi?.accessToken || ""}
                    onChange={(e) =>
                      updateConnDraft(
                        "whatsappBusinessApi",
                        "accessToken",
                        e.target.value
                      )
                    }
                    onKeyDown={(e) => handleConnEnter(e, "whatsappBusinessApi")}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Verify Token do Webhook *"
                    value={connDrafts.whatsappBusinessApi?.verifyToken || ""}
                    onChange={(e) =>
                      updateConnDraft(
                        "whatsappBusinessApi",
                        "verifyToken",
                        e.target.value
                      )
                    }
                    onKeyDown={(e) => handleConnEnter(e, "whatsappBusinessApi")}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder="WhatsApp da Dra. Jancieli p/ Resumo (opc.)"
                    value={
                      connDrafts.whatsappBusinessApi?.lawyerPersonalWhatsApp ||
                      ""
                    }
                    onChange={(e) =>
                      updateConnDraft(
                        "whatsappBusinessApi",
                        "lawyerPersonalWhatsApp",
                        e.target.value
                      )
                    }
                    onKeyDown={(e) => handleConnEnter(e, "whatsappBusinessApi")}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                  />
                  <input
                    type="password"
                    placeholder="App Secret da Meta (opc. p/ validar assinatura)"
                    value={connDrafts.whatsappBusinessApi?.appSecret || ""}
                    onChange={(e) =>
                      updateConnDraft(
                        "whatsappBusinessApi",
                        "appSecret",
                        e.target.value
                      )
                    }
                    onKeyDown={(e) => handleConnEnter(e, "whatsappBusinessApi")}
                    className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                  />
                </div>
                {testResults.whatsappBusinessApi && (
                  <p
                    className={`text-xs ${
                      testResults.whatsappBusinessApi.ok
                        ? "text-emerald-700"
                        : "text-rose-600"
                    }`}
                  >
                    {testResults.whatsappBusinessApi.message}
                  </p>
                )}
              </div>

              {/* 2. Motor de IA (Claude / APInex / Gemini / Groq / OpenAI) */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      2. Motor de IA (Claude / APInex / Gemini / Groq / OpenAI)
                    </div>
                    <div className="text-xs text-slate-500">
                      Status: {state.connections.openai?.lastSync}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={
                        !canSaveConnection("openai") ||
                        busyAction === "test-openai"
                      }
                      onClick={() => handleTestConnection("openai")}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {busyAction === "test-openai"
                        ? "Testando..."
                        : "Testar Conexão"}
                    </button>
                    <button
                      type="button"
                      disabled={
                        !canSaveConnection("openai") ||
                        busyAction === "conn-openai"
                      }
                      onClick={() => handleSaveConnection("openai", true)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                        state.connections.openai?.connected
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-900 text-white"
                      }`}
                    >
                      Salvar
                    </button>
                    {state.connections.openai?.connected && (
                      <button
                        type="button"
                        onClick={() => handleSaveConnection("openai", false)}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                      >
                        Desvincular
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <select
                    value={connDrafts.openai?.provider || "claude"}
                    onChange={(e) => {
                      const nextProv = e.target.value;
                      const defaultModels = {
                        claude: "claude-haiku-5-5",
                        apinex: "free/claude-sonnet-4.6",
                        gemini: "gemini-2.5-flash",
                        groq: "llama-3.3-70b-versatile",
                        openai: "gpt-4o-mini",
                      };
                      updateConnDraft("openai", "provider", nextProv);
                      updateConnDraft(
                        "openai",
                        "model",
                        defaultModels[nextProv] || "claude-haiku-5-5"
                      );
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                  >
                    <option value="claude">Claude (Anthropic)</option>
                    <option value="apinex">APInex (Check-in Grátis)</option>
                    <option value="gemini">Google Gemini (Grátis)</option>
                    <option value="groq">Groq (Grátis + OAB)</option>
                    <option value="openai">OpenAI (ChatGPT)</option>
                  </select>
                  <input
                    type="password"
                    placeholder={
                      (connDrafts.openai?.provider || "claude") === "claude"
                        ? "Claude API Key (sk-ant-...) *"
                        : (connDrafts.openai?.provider || "claude") === "apinex"
                        ? "APInex API Key (sk-apx-...) *"
                        : (connDrafts.openai?.provider || "claude") === "groq"
                        ? "Groq API Key (gsk_...) *"
                        : (connDrafts.openai?.provider || "claude") === "openai"
                        ? "OpenAI API Key (sk-...) *"
                        : "Gemini API Key (AIza...) *"
                    }
                    value={connDrafts.openai?.apiKey || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      const currentProv = connDrafts.openai?.provider || "claude";
                      updateConnDraft("openai", "apiKey", val);
                      if (val.startsWith("sk-ant-")) {
                        updateConnDraft("openai", "provider", "claude");
                        updateConnDraft("openai", "model", "claude-haiku-5-5");
                      } else if (val.startsWith("sk-apx-")) {
                        updateConnDraft("openai", "provider", "apinex");
                        updateConnDraft(
                          "openai",
                          "model",
                          "free/claude-sonnet-4.6"
                        );
                      } else if (val.startsWith("AIza")) {
                        updateConnDraft("openai", "provider", "gemini");
                        updateConnDraft("openai", "model", "gemini-2.5-flash");
                      } else if (val.startsWith("gsk_")) {
                        updateConnDraft("openai", "provider", "groq");
                        updateConnDraft(
                          "openai",
                          "model",
                          "llama-3.3-70b-versatile"
                        );
                      } else if (
                        val.startsWith("sk-") &&
                        currentProv !== "apinex"
                      ) {
                        updateConnDraft("openai", "provider", "openai");
                        updateConnDraft("openai", "model", "gpt-4o-mini");
                      }
                    }}
                    onKeyDown={(e) => handleConnEnter(e, "openai")}
                    className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Modelo *"
                    value={connDrafts.openai?.model ?? ""}
                    onChange={(e) =>
                      updateConnDraft("openai", "model", e.target.value)
                    }
                    onKeyDown={(e) => handleConnEnter(e, "openai")}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  <strong>Claude:</strong> <code>claude-haiku-5-5</code> |{" "}
                  <strong>APInex:</strong> <code>free/claude-sonnet-4.6</code>{" "}
                  ou <code>free/gpt-6-luna</code> | <strong>Gemini:</strong>{" "}
                  <code>gemini-2.5-flash</code>.
                </p>
                {testResults.openai && (
                  <p
                    className={`text-xs ${
                      testResults.openai.ok
                        ? "text-emerald-700"
                        : "text-rose-600"
                    }`}
                  >
                    {testResults.openai.message}
                  </p>
                )}
              </div>

              {/* 3. Agenda (Google Calendar) */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      3. Agenda da Dra. Jancieli (Google Calendar)
                    </div>
                    <div className="text-xs text-slate-500">
                      Status: {state.connections.googleCalendar?.lastSync}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={
                        !canSaveConnection("googleCalendar") ||
                        busyAction === "test-googleCalendar"
                      }
                      onClick={() => handleTestConnection("googleCalendar")}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {busyAction === "test-googleCalendar"
                        ? "Testando..."
                        : "Testar Conexão"}
                    </button>
                    <button
                      type="button"
                      disabled={
                        !canSaveConnection("googleCalendar") ||
                        busyAction === "conn-googleCalendar"
                      }
                      onClick={() =>
                        handleSaveConnection("googleCalendar", true)
                      }
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                        state.connections.googleCalendar?.connected
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-900 text-white"
                      }`}
                    >
                      Salvar
                    </button>
                    {state.connections.googleCalendar?.connected && (
                      <button
                        type="button"
                        onClick={() =>
                          handleSaveConnection("googleCalendar", false)
                        }
                        className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                      >
                        Desvincular
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Calendar ID (primary ou e-mail) *"
                    value={connDrafts.googleCalendar?.calendarId || ""}
                    onChange={(e) =>
                      updateConnDraft(
                        "googleCalendar",
                        "calendarId",
                        e.target.value
                      )
                    }
                    onKeyDown={(e) => handleConnEnter(e, "googleCalendar")}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                  />
                  <input
                    type="password"
                    placeholder="Google OAuth Access Token *"
                    value={connDrafts.googleCalendar?.accessToken || ""}
                    onChange={(e) =>
                      updateConnDraft(
                        "googleCalendar",
                        "accessToken",
                        e.target.value
                      )
                    }
                    onKeyDown={(e) => handleConnEnter(e, "googleCalendar")}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Ou Webhook Agenda (n8n/Make)"
                    value={connDrafts.googleCalendar?.webhookUrl || ""}
                    onChange={(e) =>
                      updateConnDraft(
                        "googleCalendar",
                        "webhookUrl",
                        e.target.value
                      )
                    }
                    onKeyDown={(e) => handleConnEnter(e, "googleCalendar")}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                  />
                </div>
                {testResults.googleCalendar && (
                  <p
                    className={`text-xs ${
                      testResults.googleCalendar.ok
                        ? "text-emerald-700"
                        : "text-rose-600"
                    }`}
                  >
                    {testResults.googleCalendar.message}
                  </p>
                )}
              </div>

              {/* 4. Meta Ads & Social Media */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      4. Meta Ads & Social Media
                    </div>
                    <div className="text-xs text-slate-500">
                      Status: {state.connections.adsMeta?.lastSync}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={
                        !canSaveConnection("adsMeta") ||
                        busyAction === "test-adsMeta"
                      }
                      onClick={() => handleTestConnection("adsMeta")}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {busyAction === "test-adsMeta"
                        ? "Testando..."
                        : "Testar Conexão"}
                    </button>
                    <button
                      type="button"
                      disabled={
                        !canSaveConnection("adsMeta") ||
                        busyAction === "conn-adsMeta"
                      }
                      onClick={() => handleSaveConnection("adsMeta", true)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                        state.connections.adsMeta?.connected
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-900 text-white"
                      }`}
                    >
                      Salvar
                    </button>
                    {state.connections.adsMeta?.connected && (
                      <button
                        type="button"
                        onClick={() => handleSaveConnection("adsMeta", false)}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                      >
                        Desvincular
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Ad Account ID (act_...) *"
                    value={connDrafts.adsMeta?.adAccountId || ""}
                    onChange={(e) =>
                      updateConnDraft("adsMeta", "adAccountId", e.target.value)
                    }
                    onKeyDown={(e) => handleConnEnter(e, "adsMeta")}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                  />
                  <input
                    type="password"
                    placeholder="Meta Ads Access Token *"
                    value={connDrafts.adsMeta?.accessToken || ""}
                    onChange={(e) =>
                      updateConnDraft("adsMeta", "accessToken", e.target.value)
                    }
                    onKeyDown={(e) => handleConnEnter(e, "adsMeta")}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Webhook Social Media (opc.)"
                    value={connDrafts.adsMeta?.webhookUrl || ""}
                    onChange={(e) =>
                      updateConnDraft("adsMeta", "webhookUrl", e.target.value)
                    }
                    onKeyDown={(e) => handleConnEnter(e, "adsMeta")}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                  />
                </div>
                {testResults.adsMeta && (
                  <p
                    className={`text-xs ${
                      testResults.adsMeta.ok
                        ? "text-emerald-700"
                        : "text-rose-600"
                    }`}
                  >
                    {testResults.adsMeta.message}
                  </p>
                )}
              </div>

              {/* 5. Financeiro / PIX */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      5. Financeiro / Cobrança / PIX
                    </div>
                    <div className="text-xs text-slate-500">
                      Status: {state.connections.financeiroPix?.lastSync}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={
                        !canSaveConnection("financeiroPix") ||
                        busyAction === "test-financeiroPix"
                      }
                      onClick={() => handleTestConnection("financeiroPix")}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      Validar
                    </button>
                    <button
                      type="button"
                      disabled={
                        !canSaveConnection("financeiroPix") ||
                        busyAction === "conn-financeiroPix"
                      }
                      onClick={() =>
                        handleSaveConnection("financeiroPix", true)
                      }
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                        state.connections.financeiroPix?.connected
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-900 text-white"
                      }`}
                    >
                      Salvar
                    </button>
                    {state.connections.financeiroPix?.connected && (
                      <button
                        type="button"
                        onClick={() =>
                          handleSaveConnection("financeiroPix", false)
                        }
                        className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                      >
                        Desvincular
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Chave PIX do escritório *"
                    value={connDrafts.financeiroPix?.pixKeyHint || ""}
                    onChange={(e) =>
                      updateConnDraft(
                        "financeiroPix",
                        "pixKeyHint",
                        e.target.value
                      )
                    }
                    onKeyDown={(e) => handleConnEnter(e, "financeiroPix")}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Endpoint / planilha financeira (opc.)"
                    value={connDrafts.financeiroPix?.endpointUrl || ""}
                    onChange={(e) =>
                      updateConnDraft(
                        "financeiroPix",
                        "endpointUrl",
                        e.target.value
                      )
                    }
                    onKeyDown={(e) => handleConnEnter(e, "financeiroPix")}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
                  />
                </div>
                {testResults.financeiroPix && (
                  <p
                    className={`text-xs ${
                      testResults.financeiroPix.ok
                        ? "text-emerald-700"
                        : "text-rose-600"
                    }`}
                  >
                    {testResults.financeiroPix.message}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}