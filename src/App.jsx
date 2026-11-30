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
  FileText,
  Upload,
  Search,
  Download,
  Copy,
  Shield,
  Zap,
  Layers,
  StopCircle,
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

/* ============================================================================
   MOTOR LOCAL DE EXTRAÇÃO, LIMPEZA E TRIAGEM ECONÔMICA DE PDFs (200-400+ PÁGS)
   Roda 100% no navegador da Dra. Jancieli para não sobrecarregar Vercel/Render/Supabase.
============================================================================ */

const PT_STOPWORDS = new Set([
  "a", "o", "as", "os", "de", "do", "da", "dos", "das", "em", "no", "na",
  "nos", "nas", "um", "uma", "uns", "umas", "para", "por", "com", "sem",
  "que", "se", "ao", "aos", "pelo", "pela", "pelos", "pelas", "sobre",
  "entre", "ate", "como", "mais", "menos", "muito", "muita", "foi", "ser",
  "sao", "esta", "este", "essa", "esse", "isso", "isto", "qual", "quais",
  "quem", "onde", "quando", "porque", "nao", "sim", "mas", "ou", "e", "ja",
  "ter", "tem", "tinha", "foram", "sera", "pode", "podem", "seu", "sua",
  "seus", "suas", "processo", "autos", "pagina", "paginas", "folha", "folhas",
]);

function normalizeSearchStr(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Carrega PDF.js sob demanda (via CDN) sem exigir novas bibliotecas no package.json.
 */
function loadPdfJsLibrary() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Ambiente sem navegador."));
  }
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);

  const cdnPairs = [
    {
      lib: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
      worker:
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
    },
    {
      lib: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js",
      worker:
        "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js",
    },
  ];

  const tryLoad = (index) =>
    new Promise((resolve, reject) => {
      if (index >= cdnPairs.length) {
        reject(
          new Error(
            "Não foi possível carregar o leitor local de PDF. Verifique sua conexão com a internet."
          )
        );
        return;
      }
      const pair = cdnPairs[index];
      const script = document.createElement("script");
      script.src = pair.lib;
      script.async = true;
      script.onload = () => {
        if (window.pdfjsLib) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = pair.worker;
          resolve(window.pdfjsLib);
        } else {
          tryLoad(index + 1).then(resolve).catch(reject);
        }
      };
      script.onerror = () => {
        tryLoad(index + 1).then(resolve).catch(reject);
      };
      document.head.appendChild(script);
    });

  return tryLoad(0);
}

/**
 * Limpa cabeçalhos repetitivos, rodapés e assinaturas digitais de PJe / e-SAJ / Projudi / eProc.
 */
function cleanAndProcessExtractedPages(rawPages, anonymizeLgpd) {
  const totalPages = rawPages.length;
  const lineFreq = new Map();

  // Conta frequência de linhas curtas que se repetem em muitas páginas (cabeçalhos/rodapés)
  for (const p of rawPages) {
    const uniqueLines = new Set(
      String(p.rawText || "")
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l.length >= 6 && l.length <= 130)
    );
    for (const line of uniqueLines) {
      const key = line.replace(/\d+/g, "#");
      lineFreq.set(key, (lineFreq.get(key) || 0) + 1);
    }
  }

  const repeatThreshold = Math.max(4, Math.floor(totalPages * 0.25));
  const boilerplatePatterns = [
    /^assinado eletronicamente por[:\s].*/i,
    /^documento assinado digitalmente.*/i,
    /^n[uú]mero do documento[:\s].*/i,
    /^n[uú]m\.\s*\d+\s*-\s*p[aá]g\.\s*\d+/i,
    /^p[aá]gina\s*\d+\s*(de|\/)\s*\d+$/i,
    /^fls?\.\s*\d+$/i,
    /^para conferir o original.*$/i,
    /^este documento [eé] c[oó]pia do original.*$/i,
    /^c[oó]digo de verifica[çc][aã]o[:\s].*/i,
    /^chave de acesso[:\s].*/i,
    /^mp\s*2\.200-2\/2001.*/i,
    /^https?:\/\/\S*(pje|esaj|projudi|eproc|tj[a-z]{2}|trt\d*|trf\d*)\S*/i,
  ];

  let rawChars = 0;
  let cleanedChars = 0;
  const scannedPageNumbers = [];

  const pages = rawPages.map((p) => {
    const raw = String(p.rawText || "");
    rawChars += raw.length;

    const lines = raw.split("\n");
    const keptLines = [];
    for (const rawLine of lines) {
      const trimmed = rawLine.replace(/\s+/g, " ").trim();
      if (!trimmed) continue;
      if (boilerplatePatterns.some((rx) => rx.test(trimmed))) continue;
      const freqKey = trimmed.replace(/\d+/g, "#");
      if (trimmed.length <= 130 && (lineFreq.get(freqKey) || 0) >= repeatThreshold) {
        continue;
      }
      keptLines.push(trimmed);
    }

    let text = keptLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();

    if (anonymizeLgpd && text) {
      // Mascara CPF, CNPJ, e-mails e telefones, preservando o número CNJ do processo
      text = text
        .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, "[CPF-OCULTO]")
        .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, "[CNPJ-OCULTO]")
        .replace(
          /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
          "[EMAIL-OCULTO]"
        )
        .replace(
          /(?:\+?55\s?)?(?:\(?\d{2}\)?\s?)(?:9?\d{4}[-\s]?\d{4})\b/g,
          "[TEL-OCULTO]"
        );
    }

    cleanedChars += text.length;
    const isScanned = text.length < 40;
    if (isScanned) scannedPageNumbers.push(p.page);

    return {
      page: p.page,
      text,
      isScanned,
      score: scoreLegalPageRelevance(p.page, totalPages, text),
    };
  });

  const charsSavedPct =
    rawChars > 0
      ? Math.max(0, Math.min(95, Math.round(((rawChars - cleanedChars) / rawChars) * 100)))
      : 0;

  return {
    pages,
    totalPages,
    rawChars,
    cleanedChars,
    charsSavedPct,
    scannedPageNumbers,
  };
}

/**
 * Pontua localmente cada página para o Modo Ultra-Econômico priorizar peças decisivas.
 */
function scoreLegalPageRelevance(pageNum, totalPages, text) {
  if (!text || text.length < 40) return -100;
  const norm = normalizeSearchStr(text);
  let score = 0;

  // Início (petição inicial / capa) e final (sentença / decisões recentes) sempre têm prioridade
  if (pageNum <= 8) score += 28;
  if (pageNum > Math.max(8, totalPages - 12)) score += 26;

  const highValueTerms = [
    ["sentenca", 26],
    ["dispositivo", 24],
    ["julgo procedente", 28],
    ["julgo improcedente", 28],
    ["parcialmente procedente", 28],
    ["acordao", 24],
    ["decisao", 16],
    ["despacho", 12],
    ["tutela", 16],
    ["liminar", 16],
    ["peticao inicial", 22],
    ["contestacao", 20],
    ["replica", 16],
    ["embargos", 18],
    ["recurso", 16],
    ["apelacao", 16],
    ["agravo", 16],
    ["laudo pericial", 22],
    ["pericia", 15],
    ["audiencia", 15],
    ["depoimento", 15],
    ["testemunha", 14],
    ["liquidacao", 16],
    ["calculo", 12],
    ["homologo", 18],
    ["condeno", 20],
    ["prescricao", 18],
    ["decadencia", 18],
    ["valor da causa", 16],
    ["dos pedidos", 18],
    ["requer a", 12],
    ["intimacao", 10],
    ["prazo", 10],
  ];

  const bureaucracyTerms = [
    ["procuracao ad judicia", -16],
    ["substabelecimento", -16],
    ["comprovante de residencia", -16],
    ["aviso de recebimento", -14],
    ["guia de recolhimento", -14],
    ["certidao de publicacao", -10],
    ["termo de juntada", -10],
    ["fatura de energia", -14],
    ["extrato bancario", -6],
  ];

  for (const [term, weight] of highValueTerms) {
    if (norm.includes(term)) score += weight;
  }
  for (const [term, weight] of bureaucracyTerms) {
    if (norm.includes(term)) score += weight;
  }

  return score;
}

/**
 * Monta blocos econômicos (~26 mil caracteres cada) conforme o modo escolhido.
 */
function buildAnalysisChunks(pages, mode = "economy") {
  const usefulPages = pages.filter((p) => !p.isScanned && p.text.length >= 40);
  if (usefulPages.length === 0) return { chunks: [], selectedPagesCount: 0, totalChars: 0 };

  let chosenPages = usefulPages;

  if (mode === "economy") {
    // Seleciona páginas de maior relevância jurídica até o teto ultra-econômico (~115k chars ≈ 28k-35k tokens)
    const MAX_ECONOMY_CHARS = 115000;
    const ranked = [...usefulPages].sort((a, b) => b.score - a.score || a.page - b.page);
    const picked = [];
    let accChars = 0;
    for (const p of ranked) {
      if (accChars + p.text.length > MAX_ECONOMY_CHARS && picked.length >= 12) {
        continue;
      }
      picked.push(p);
      accChars += p.text.length;
      if (accChars >= MAX_ECONOMY_CHARS) break;
    }
    chosenPages = picked.sort((a, b) => a.page - b.page);
  }

  const MAX_CHUNK_CHARS = 26000;
  const chunks = [];
  let currentParts = [];
  let currentChars = 0;
  let startPage = null;
  let endPage = null;

  for (const p of chosenPages) {
    const pageBlock = `[PÁGINA ${p.page}]\n${p.text.slice(0, 12000)}\n`;
    if (currentChars + pageBlock.length > MAX_CHUNK_CHARS && currentParts.length > 0) {
      chunks.push({
        pageRange: startPage === endPage ? `${startPage}` : `${startPage}-${endPage}`,
        text: currentParts.join("\n"),
      });
      currentParts = [];
      currentChars = 0;
      startPage = null;
      endPage = null;
    }
    if (startPage === null) startPage = p.page;
    endPage = p.page;
    currentParts.push(pageBlock);
    currentChars += pageBlock.length;
  }

  if (currentParts.length > 0) {
    chunks.push({
      pageRange: startPage === endPage ? `${startPage}` : `${startPage}-${endPage}`,
      text: currentParts.join("\n"),
    });
  }

  const totalChars = chunks.reduce((acc, c) => acc + c.text.length, 0);
  return { chunks, selectedPagesCount: chosenPages.length, totalChars };
}

/**
 * Busca local (RAG no navegador) para responder perguntas enviando apenas as 8 páginas mais relevantes.
 */
function findRelevantPagesLocal(pages, question, maxPages = 8) {
  if (!Array.isArray(pages) || pages.length === 0) return [];
  const normQ = normalizeSearchStr(question);
  const tokens = Array.from(
    new Set(
      normQ
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !PT_STOPWORDS.has(w))
    )
  );
  if (tokens.length === 0) return [];

  const scored = [];
  for (const p of pages) {
    if (p.isScanned || !p.text) continue;
    const normT = normalizeSearchStr(p.text);
    let score = 0;
    for (const tk of tokens) {
      if (normT.includes(tk)) {
        const occurrences = normT.split(tk).length - 1;
        score += 4 + Math.min(occurrences, 6);
      }
    }
    if (score > 0) {
      scored.push({ page: p.page, text: p.text, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.page - b.page);
  return scored.slice(0, maxPages).sort((a, b) => a.page - b.page);
}

/**
 * Estima custo aproximado em reais no Claude Haiku 5.5 apenas como referência prática.
 */
function estimateHaikuCostBRL(tokens) {
  const usd = (Number(tokens || 0) / 1_000_000) * 0.55;
  const brl = usd * 6.0;
  return brl < 0.01 ? "R$ 0,01" : formatBRL(brl);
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

  // Analisador Econômico de Processos PDF (200 a 400+ páginas)
  const [pdfDocData, setPdfDocData] = useState(null); // { fileName, rawPages, pages, totalPages, rawChars, cleanedChars, charsSavedPct, scannedPageNumbers }
  const [pdfExtracting, setPdfExtracting] = useState(false);
  const [pdfExtractProgress, setPdfExtractProgress] = useState({ current: 0, total: 0 });
  const [pdfAnonymizeLgpd, setPdfAnonymizeLgpd] = useState(true);
  const [pdfMode, setPdfMode] = useState("economy"); // "economy" | "full"
  const [pdfFocusArea, setPdfFocusArea] = useState("Análise Jurídica Geral");
  const [pdfCustomInstruction, setPdfCustomInstruction] = useState("");
  const [pdfAnalyzing, setPdfAnalyzing] = useState(false);
  const [pdfAnalyzeProgress, setPdfAnalyzeProgress] = useState({
    stage: "",
    current: 0,
    total: 0,
    tokensSoFar: 0,
  });
  const [selectedAnalysisId, setSelectedAnalysisId] = useState("");
  const [processQuestion, setProcessQuestion] = useState("");
  const [askingProcess, setAskingProcess] = useState(false);
  const [confirmDeleteAnalysisId, setConfirmDeleteAnalysisId] = useState("");
  const pdfAbortRef = useRef(false);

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

  /* =========================================================================
     ANALISADOR ECONÔMICO DE PROCESSOS PDF (EXTRAÇÃO LOCAL + MAP-REDUCE + RAG)
  ========================================================================= */

  const handlePdfFileSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";

    setPdfExtracting(true);
    setPdfExtractProgress({ current: 0, total: 0 });

    try {
      const isTxt =
        file.name.toLowerCase().endsWith(".txt") || file.type === "text/plain";
      let rawPages = [];

      if (isTxt) {
        const fullTxt = await file.text();
        // Divide texto puro em blocos virtuais de ~3.000 caracteres por página
        const pageSize = 3000;
        const count = Math.max(1, Math.ceil(fullTxt.length / pageSize));
        for (let i = 0; i < count; i += 1) {
          rawPages.push({
            page: i + 1,
            rawText: fullTxt.slice(i * pageSize, (i + 1) * pageSize),
          });
        }
        setPdfExtractProgress({ current: count, total: count });
      } else {
        const pdfjsLib = await loadPdfJsLibrary();
        const arrayBuffer = await file.arrayBuffer();
        const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
        const pdf = await loadingTask.promise;
        const numPages = pdf.numPages;
        setPdfExtractProgress({ current: 0, total: numPages });

        for (let pageNum = 1; pageNum <= numPages; pageNum += 1) {
          const page = await pdf.getPage(pageNum);
          const content = await page.getTextContent();
          const lines = [];
          let lastY = null;
          let currentLine = [];

          for (const item of content.items) {
            const str = String(item.str || "");
            const y = item.transform ? Math.round(item.transform[5]) : null;
            if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
              lines.push(currentLine.join(" ").trim());
              currentLine = [];
            }
            if (str) currentLine.push(str);
            if (y !== null) lastY = y;
          }
          if (currentLine.length > 0) {
            lines.push(currentLine.join(" ").trim());
          }

          rawPages.push({
            page: pageNum,
            rawText: lines.filter(Boolean).join("\n"),
          });

          if (pageNum % 6 === 0 || pageNum === numPages) {
            setPdfExtractProgress({ current: pageNum, total: numPages });
            // Libera a thread principal para manter o navegador fluido em PDFs de 400+ páginas
            await new Promise((r) => window.setTimeout(r, 0));
          }
        }
      }

      const processed = cleanAndProcessExtractedPages(rawPages, pdfAnonymizeLgpd);
      setPdfDocData({
        fileName: file.name,
        fileSizeMB: (file.size / (1024 * 1024)).toFixed(1),
        rawPages,
        ...processed,
      });

      const usefulCount = processed.totalPages - processed.scannedPageNumbers.length;
      if (usefulCount === 0) {
        notify(
          "Atenção: este PDF parece ser 100% escaneado como imagem (sem texto selecionável). Passe em um OCR antes de analisar."
        );
      } else {
        notify(
          `Texto extraído localmente (${processed.totalPages} págs • ${processed.charsSavedPct}% de lixo processual removido)!`
        );
      }
    } catch (err) {
      notify(err?.message || "Erro ao ler o arquivo PDF no navegador.");
    } finally {
      setPdfExtracting(false);
    }
  };

  const handleTogglePdfAnonymize = () => {
    const nextVal = !pdfAnonymizeLgpd;
    setPdfAnonymizeLgpd(nextVal);
    if (pdfDocData?.rawPages) {
      const reprocessed = cleanAndProcessExtractedPages(
        pdfDocData.rawPages,
        nextVal
      );
      setPdfDocData((prev) => ({
        ...prev,
        ...reprocessed,
      }));
    }
  };

  const handleCancelProcessAnalysis = () => {
    pdfAbortRef.current = true;
    notify("Cancelando análise após o bloco atual...");
  };

  const handleStartProcessAnalysis = async () => {
    if (!pdfDocData) return;
    const { chunks, selectedPagesCount } = buildAnalysisChunks(
      pdfDocData.pages,
      pdfMode
    );
    if (chunks.length === 0) {
      notify(
        "Nenhuma página com texto legível foi encontrada. Se o PDF for escaneado (imagem), rode um OCR primeiro."
      );
      return;
    }

    pdfAbortRef.current = false;
    setPdfAnalyzing(true);
    setPdfAnalyzeProgress({
      stage: "Preparando blocos econômicos...",
      current: 0,
      total: chunks.length,
      tokensSoFar: 0,
    });

    const chunkSummaries = [];
    let totalIn = 0;
    let totalOut = 0;
    const currentProvider = state?.connections?.openai?.provider || "claude";
    // Pausa segura entre blocos para nunca tomar bloqueio de taxa (15 req/min no APInex/Gemini grátis)
    const paceMs =
      currentProvider === "apinex" || currentProvider === "gemini" ? 4200 : 1400;

    try {
      for (let i = 0; i < chunks.length; i += 1) {
        if (pdfAbortRef.current) {
          notify("Análise interrompida pela usuária.");
          return;
        }

        const chunk = chunks[i];
        setPdfAnalyzeProgress({
          stage: `Lendo bloco ${i + 1} de ${chunks.length} (Págs. ${chunk.pageRange})...`,
          current: i + 1,
          total: chunks.length,
          tokensSoFar: totalIn + totalOut,
        });

        let attempt = 0;
        let chunkRes = null;
        while (attempt < 3) {
          try {
            chunkRes = await apiFetch("/api/process/analyze-chunk", {
              method: "POST",
              body: JSON.stringify({
                fileName: pdfDocData.fileName,
                chunkIndex: i + 1,
                totalChunks: chunks.length,
                pageRange: chunk.pageRange,
                text: chunk.text,
                focusArea: pdfFocusArea,
                customInstruction: pdfCustomInstruction.trim(),
              }),
            });
            break;
          } catch (err) {
            attempt += 1;
            const isRate = /429|rate|limit|timeout|503|502/i.test(err.message || "");
            if (attempt >= 3 || !isRate || pdfAbortRef.current) {
              throw err;
            }
            const waitSec = attempt * 12;
            setPdfAnalyzeProgress({
              stage: `Limite de velocidade da IA — aguardando ${waitSec}s para retomar bloco ${i + 1}...`,
              current: i + 1,
              total: chunks.length,
              tokensSoFar: totalIn + totalOut,
            });
            await new Promise((r) => window.setTimeout(r, waitSec * 1000));
          }
        }

        if (chunkRes?.ok) {
          totalIn += Number(chunkRes.usage?.inputTokens || 0);
          totalOut += Number(chunkRes.usage?.outputTokens || 0);
          chunkSummaries.push({
            pageRange: chunk.pageRange,
            summary: chunkRes.summary,
          });
        }

        if (i < chunks.length - 1 && !pdfAbortRef.current) {
          await new Promise((r) => window.setTimeout(r, paceMs));
        }
      }

      if (pdfAbortRef.current) {
        notify("Análise interrompida antes da consolidação final.");
        return;
      }

      setPdfAnalyzeProgress({
        stage: "Consolidando Dossiê Jurídico final com citações de páginas...",
        current: chunks.length,
        total: chunks.length,
        tokensSoFar: totalIn + totalOut,
      });

      const finalRes = await apiFetch("/api/process/consolidate", {
        method: "POST",
        body: JSON.stringify({
          fileName: pdfDocData.fileName,
          totalPages: pdfDocData.totalPages,
          analyzedPages: selectedPagesCount,
          scannedPages: pdfDocData.scannedPageNumbers.length,
          mode: pdfMode,
          focusArea: pdfFocusArea,
          customInstruction: pdfCustomInstruction.trim(),
          chunkSummaries,
          tokenStats: {
            inputTokens: totalIn,
            outputTokens: totalOut,
            charsSavedPct: pdfDocData.charsSavedPct,
          },
        }),
      });

      if (finalRes.state) setState(finalRes.state);
      if (finalRes.record?.id) setSelectedAnalysisId(finalRes.record.id);
      notify(
        `Dossiê concluído! Total: ${(
          (finalRes.usage?.totalInputTokens || 0) +
          (finalRes.usage?.totalOutputTokens || 0)
        ).toLocaleString("pt-BR")} tokens.`
      );
    } catch (err) {
      notify(`Erro durante a análise: ${err.message}`);
    } finally {
      setPdfAnalyzing(false);
    }
  };

  const handleAskProcessQuestion = async (e) => {
    e.preventDefault();
    const activeRec =
      (state?.processAnalyses || []).find((p) => p.id === selectedAnalysisId) ||
      state?.processAnalyses?.[0] ||
      null;
    if (!processQuestion.trim() || (!activeRec && !pdfDocData)) return;

    setAskingProcess(true);
    try {
      const samePdfLoaded =
        pdfDocData &&
        (!activeRec || pdfDocData.fileName === activeRec.fileName);
      const relevantExcerpts = samePdfLoaded
        ? findRelevantPagesLocal(pdfDocData.pages, processQuestion.trim(), 8)
        : [];

      const res = await apiFetch("/api/process/ask", {
        method: "POST",
        body: JSON.stringify({
          analysisId: activeRec?.id || "",
          fileName: activeRec?.fileName || pdfDocData?.fileName || "Processo.pdf",
          consolidatedSummary: activeRec?.analysis || "",
          question: processQuestion.trim(),
          relevantExcerpts,
        }),
      });

      if (res.state) setState(res.state);
      setProcessQuestion("");
      notify(
        relevantExcerpts.length > 0
          ? `Respondido consultando ${relevantExcerpts.length} páginas relevantes (${(
              (res.usage?.inputTokens || 0) + (res.usage?.outputTokens || 0)
            ).toLocaleString("pt-BR")} tokens)!`
          : "Respondido com base no dossiê consolidado."
      );
    } catch (err) {
      notify(err.message);
    } finally {
      setAskingProcess(false);
    }
  };

  const handleDeleteProcessAnalysis = async (id) => {
    setBusyAction(`del-proc-${id}`);
    try {
      const res = await apiFetch(`/api/process/analyses/${id}`, {
        method: "DELETE",
      });
      setState(res.state);
      setConfirmDeleteAnalysisId("");
      if (selectedAnalysisId === id) setSelectedAnalysisId("");
      notify("Dossiê removido do histórico.");
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleCopyAnalysis = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      notify("Dossiê copiado para a área de transferência.");
    } catch {
      notify("Não foi possível copiar automaticamente.");
    }
  };

  const handleDownloadAnalysisTxt = (record) => {
    try {
      const qaText = (record.qaHistory || [])
        .map(
          (qa, idx) =>
            `\n--- PERGUNTA ${idx + 1} (${qa.createdAt}) ---\nP: ${qa.question}\nR: ${qa.answer}`
        )
        .join("\n");
      const content = `DOSSIÊ PROCESSUAL — ${state?.firmName || "Central Jurídica"}\nArquivo: ${
        record.fileName
      }\nData: ${record.createdAt}\nPáginas analisadas: ${record.analyzedPages}/${
        record.totalPages
      } (${record.mode === "economy" ? "Modo Ultra-Econômico" : "Modo Integral"})\nModelo: ${
        record.model
      } | Tokens: ${(record.inputTokens || 0) + (record.outputTokens || 0)}\n\n${
        record.analysis
      }\n${qaText}`;
      const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `dossie-${record.fileName.replace(/\.[^.]+$/, "")}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify("Arquivo .txt baixado com sucesso.");
    } catch {
      notify("Erro ao exportar arquivo .txt.");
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

  const pdfChunkPreview = useMemo(() => {
    if (!pdfDocData) return null;
    const eco = buildAnalysisChunks(pdfDocData.pages, "economy");
    const full = buildAnalysisChunks(pdfDocData.pages, "full");
    return {
      ecoChunks: eco.chunks.length,
      ecoPages: eco.selectedPagesCount,
      ecoEstTokens: Math.ceil(eco.totalChars / 3.7) + eco.chunks.length * 900 + 3500,
      fullChunks: full.chunks.length,
      fullPages: full.selectedPagesCount,
      fullEstTokens:
        Math.ceil(full.totalChars / 3.7) + full.chunks.length * 900 + 4500,
    };
  }, [pdfDocData]);

  const activeProcessRecord = useMemo(() => {
    const list = state?.processAnalyses || [];
    if (list.length === 0) return null;
    return list.find((p) => p.id === selectedAnalysisId) || list[0];
  }, [state?.processAnalyses, selectedAnalysisId]);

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
    { id: "processos", label: "Processos PDF (IA)", icon: FileText },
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
            7. ANALISADOR ECONÔMICO DE PROCESSOS PDF (200 A 400+ PÁGINAS)
        =================================================================== */}
        {activeTab === "processos" && (
          <div className="space-y-6">
            {/* Cabeçalho explicativo e alerta LGPD */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-700">
                    <FileText className="h-4 w-4 text-indigo-600" />
                    <span>Leitura Econômica de Autos (200 a 400+ Páginas)</span>
                  </div>
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                    Analisador de Processos PDF com Economia Extrema de Tokens
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600">
                    O PDF é lido e limpo <strong>100% no seu navegador</strong> (nunca
                    sobe o arquivo bruto para o servidor), remove cabeçalhos/assinaturas
                    do PJe/e-SAJ e envia apenas blocos enxutos para a IA.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">
                    <Bot className="h-3.5 w-3.5 text-indigo-600" />
                    <span>
                      Motor atual:{" "}
                      <strong>
                        {(state.connections?.openai?.provider || "IA").toUpperCase()} (
                        {state.connections?.openai?.model || "padrão"})
                      </strong>
                    </span>
                  </span>
                </div>
              </div>

              {/* Aviso de sigilo OAB/LGPD caso esteja no APInex */}
              {state.connections?.openai?.provider === "apinex" && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900 flex items-start gap-2.5">
                  <Shield className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <strong>Aviso de Sigilo (OAB / LGPD):</strong> Você está usando o{" "}
                    <strong>APInex</strong> (servidor intermediário). Mantenha a opção{" "}
                    <strong>Anonimizar CPFs/CNPJs/E-mails</strong> ativada abaixo para
                    testes ou conecte a chave oficial da Anthropic (
                    <code>claude-haiku-5-5</code>) para processos sigilosos reais (~R$ 0,08
                    a R$ 0,40 por processo de 400 págs).
                  </div>
                </div>
              )}

              {/* Área de upload + controles de economia */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
                <div className="lg:col-span-5 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-5 flex flex-col items-center justify-center text-center space-y-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white">
                    <Upload className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      {pdfDocData
                        ? pdfDocData.fileName
                        : "Anexe o PDF inteiro do processo (PJe, e-SAJ, eProc)"}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Suporta arquivos grandes de 200 a 500+ páginas (.pdf ou .txt)
                    </p>
                  </div>

                  <label className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 transition cursor-pointer">
                    <Upload className="h-4 w-4" />
                    <span>
                      {pdfExtracting
                        ? `Extraindo pág. ${pdfExtractProgress.current}/${pdfExtractProgress.total}...`
                        : pdfDocData
                        ? "Trocar PDF"
                        : "Selecionar PDF do Processo"}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.txt,application/pdf,text/plain"
                      disabled={pdfExtracting || pdfAnalyzing}
                      onChange={handlePdfFileSelect}
                      className="hidden"
                    />
                  </label>

                  {pdfDocData && (
                    <div className="w-full rounded-lg bg-white border border-slate-200 p-2.5 text-[11px] text-slate-600 grid grid-cols-3 gap-2">
                      <div>
                        <span className="block text-slate-400">Páginas</span>
                        <strong className="text-slate-900">
                          {pdfDocData.totalPages} ({pdfDocData.fileSizeMB} MB)
                        </strong>
                      </div>
                      <div>
                        <span className="block text-slate-400">Lixo Removido</span>
                        <strong className="text-emerald-700">
                          -{pdfDocData.charsSavedPct}% tokens
                        </strong>
                      </div>
                      <div>
                        <span className="block text-slate-400">Sem Texto (Scan)</span>
                        <strong
                          className={
                            pdfDocData.scannedPageNumbers.length > 0
                              ? "text-amber-700"
                              : "text-slate-900"
                          }
                        >
                          {pdfDocData.scannedPageNumbers.length} págs
                        </strong>
                      </div>
                    </div>
                  )}
                </div>

                {/* Configurações de economia e instrução personalizada */}
                <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-slate-50/40 p-4 space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={pdfAnalyzing}
                      onClick={() => setPdfMode("economy")}
                      className={`text-left rounded-xl border p-3 transition cursor-pointer ${
                        pdfMode === "economy"
                          ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                          : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                          <Zap className="h-3.5 w-3.5 text-amber-400" />
                          Modo Ultra-Econômico
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            pdfMode === "economy"
                              ? "bg-emerald-500/20 text-emerald-200"
                              : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          -80% tokens
                        </span>
                      </div>
                      <p
                        className={`text-[11px] mt-1 ${
                          pdfMode === "economy" ? "text-slate-300" : "text-slate-500"
                        }`}
                      >
                        Prioriza Inicial, Contestação, Sentença, Decisões, Laudos e
                        Cálculos ignorando burocracia.
                      </p>
                      {pdfChunkPreview && (
                        <p
                          className={`text-[11px] font-semibold mt-1.5 ${
                            pdfMode === "economy" ? "text-amber-300" : "text-indigo-700"
                          }`}
                        >
                          ~{pdfChunkPreview.ecoPages} págs decisivas •{" "}
                          {pdfChunkPreview.ecoChunks} blocos • ~
                          {pdfChunkPreview.ecoEstTokens.toLocaleString("pt-BR")} tokens (
                          {estimateHaikuCostBRL(pdfChunkPreview.ecoEstTokens)} no Haiku)
                        </p>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={pdfAnalyzing}
                      onClick={() => setPdfMode("full")}
                      className={`text-left rounded-xl border p-3 transition cursor-pointer ${
                        pdfMode === "full"
                          ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                          : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                          <Layers className="h-3.5 w-3.5 text-indigo-400" />
                          Modo Leitura Integral
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            pdfMode === "full"
                              ? "bg-indigo-500/25 text-indigo-200"
                              : "bg-indigo-50 text-indigo-700"
                          }`}
                        >
                          100% do texto
                        </span>
                      </div>
                      <p
                        className={`text-[11px] mt-1 ${
                          pdfMode === "full" ? "text-slate-300" : "text-slate-500"
                        }`}
                      >
                        Lê todas as páginas com texto em blocos seguros (Map-Reduce) sem
                        estourar servidor nem contexto.
                      </p>
                      {pdfChunkPreview && (
                        <p
                          className={`text-[11px] font-semibold mt-1.5 ${
                            pdfMode === "full" ? "text-amber-300" : "text-indigo-700"
                          }`}
                        >
                          {pdfChunkPreview.fullPages} págs úteis •{" "}
                          {pdfChunkPreview.fullChunks} blocos • ~
                          {pdfChunkPreview.fullEstTokens.toLocaleString("pt-BR")} tokens (
                          {estimateHaikuCostBRL(pdfChunkPreview.fullEstTokens)} no Haiku)
                        </p>
                      )}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <select
                      value={pdfFocusArea}
                      disabled={pdfAnalyzing}
                      onChange={(e) => setPdfFocusArea(e.target.value)}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                    >
                      <option>Análise Jurídica Geral</option>
                      <option>Direito Trabalhista (Verbas, Provas e Sentença)</option>
                      <option>Direito Cível / Contratos / Indenizações</option>
                      <option>Direito de Família e Sucessões</option>
                      <option>Direito Previdenciário (INSS / Perícia / CNIS)</option>
                      <option>Análise para Recurso / Contrarrazões</option>
                      <option>Liquidação de Sentença e Cálculos</option>
                    </select>

                    <button
                      type="button"
                      disabled={pdfAnalyzing}
                      onClick={handleTogglePdfAnonymize}
                      className={`inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                        pdfAnonymizeLgpd
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-slate-300 bg-white text-slate-600"
                      }`}
                    >
                      <Shield className="h-3.5 w-3.5" />
                      <span>
                        Anonimizar CPF/CNPJ/E-mail (LGPD):{" "}
                        {pdfAnonymizeLgpd ? "ON" : "OFF"}
                      </span>
                    </button>
                  </div>

                  <input
                    type="text"
                    disabled={pdfAnalyzing}
                    value={pdfCustomInstruction}
                    onChange={(e) => setPdfCustomInstruction(e.target.value)}
                    placeholder="Instrução específica opcional (ex.: Verificar prescrição bienal, pontos fracos da contestação ou teses para recurso)"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                  />

                  {/* Barra de progresso ou botão iniciar */}
                  {pdfAnalyzing ? (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-indigo-950">
                          {pdfAnalyzeProgress.stage}
                        </span>
                        <span className="text-indigo-700 font-medium shrink-0">
                          {pdfAnalyzeProgress.tokensSoFar.toLocaleString("pt-BR")} tokens
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-indigo-200 overflow-hidden">
                        <div
                          className="h-full bg-indigo-700 transition-all duration-300"
                          style={{
                            width: `${
                              pdfAnalyzeProgress.total > 0
                                ? Math.min(
                                    100,
                                    Math.round(
                                      (pdfAnalyzeProgress.current /
                                        pdfAnalyzeProgress.total) *
                                        100
                                    )
                                  )
                                : 10
                            }%`,
                          }}
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleCancelProcessAnalysis}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                        >
                          <StopCircle className="h-3.5 w-3.5" />
                          <span>Cancelar Análise</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500">
                        {pdfDocData?.scannedPageNumbers?.length > 0
                          ? `Aviso: ${pdfDocData.scannedPageNumbers.length} pág(s) são imagens escaneadas sem texto (ex.: págs. ${pdfDocData.scannedPageNumbers
                              .slice(0, 6)
                              .join(", ")}).`
                          : "Texto integral fica apenas na memória local; somente o dossiê final é salvo no banco."}
                      </span>
                      <button
                        type="button"
                        disabled={!pdfDocData || pdfExtracting}
                        onClick={handleStartProcessAnalysis}
                        className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                      >
                        <Sparkles className="h-4 w-4" />
                        <span>Iniciar Análise Econômica</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Histórico de Dossiês + Visualizador + Perguntas Direcionadas (RAG Local) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Lista lateral de processos analisados */}
              <section className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-sm font-bold text-slate-900">
                    Dossiês Salvos ({(state.processAnalyses || []).length}/40)
                  </h3>
                  <span className="text-[11px] text-slate-400">Resumo compacto</span>
                </div>

                {!(state.processAnalyses || []).length ? (
                  <p className="text-xs text-slate-500 p-3 rounded-xl bg-slate-50 border border-slate-100">
                    Nenhum processo analisado ainda. Anexe um PDF acima para gerar o
                    primeiro dossiê jurídico econômico.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
                    {state.processAnalyses.map((rec) => {
                      const active = activeProcessRecord?.id === rec.id;
                      const totalTok =
                        Number(rec.inputTokens || 0) + Number(rec.outputTokens || 0);
                      return (
                        <div
                          key={rec.id}
                          className={`rounded-xl border p-3 transition ${
                            active
                              ? "border-slate-900 bg-slate-900 text-white"
                              : "border-slate-200 bg-white hover:bg-slate-50 text-slate-900"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAnalysisId(rec.id);
                              setConfirmDeleteAnalysisId("");
                            }}
                            className="w-full text-left cursor-pointer space-y-1"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs sm:text-sm font-bold line-clamp-2">
                                {rec.fileName}
                              </span>
                              <span
                                className={`text-[10px] rounded-full px-2 py-0.5 shrink-0 font-semibold ${
                                  active
                                    ? "bg-white/15 text-amber-200"
                                    : "bg-indigo-50 text-indigo-700"
                                }`}
                              >
                                {rec.mode === "economy" ? "Econômico" : "Integral"}
                              </span>
                            </div>
                            <p
                              className={`text-[11px] ${
                                active ? "text-slate-300" : "text-slate-500"
                              }`}
                            >
                              {rec.analyzedPages}/{rec.totalPages} págs •{" "}
                              {totalTok.toLocaleString("pt-BR")} tokens • {rec.createdAt}
                            </p>
                          </button>

                          <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between">
                            <span
                              className={`text-[10px] truncate ${
                                active ? "text-slate-300" : "text-slate-400"
                              }`}
                            >
                              {rec.model}
                            </span>
                            {confirmDeleteAnalysisId !== rec.id ? (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteAnalysisId(rec.id)}
                                className={`text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                                  active
                                    ? "text-rose-300 hover:text-rose-200"
                                    : "text-slate-400 hover:text-rose-600"
                                }`}
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Excluir</span>
                              </button>
                            ) : (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={busyAction === `del-proc-${rec.id}`}
                                  onClick={() => handleDeleteProcessAnalysis(rec.id)}
                                  className="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-semibold text-white cursor-pointer"
                                >
                                  Confirmar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteAnalysisId("")}
                                  className="rounded bg-slate-200 px-2 py-0.5 text-[10px] text-slate-800 cursor-pointer"
                                >
                                  Não
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Visualizador do Dossiê + Perguntas Direcionadas */}
              <section className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
                {!activeProcessRecord ? (
                  <div className="py-12 text-center space-y-2">
                    <FileText className="h-9 w-9 text-slate-300 mx-auto" />
                    <p className="text-sm font-semibold text-slate-700">
                      Nenhum dossiê selecionado
                    </p>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      Anexe um processo PDF acima (200 a 400+ páginas) e clique em{" "}
                      <strong>Iniciar Análise Econômica</strong> para gerar o dossiê
                      estruturado com citações de páginas <code>[p. X]</code>.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="border-b border-slate-100 pb-4 flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold text-slate-900">
                          {activeProcessRecord.fileName}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {activeProcessRecord.focusArea} •{" "}
                          {activeProcessRecord.analyzedPages}/
                          {activeProcessRecord.totalPages} páginas analisadas •{" "}
                          {(
                            Number(activeProcessRecord.inputTokens || 0) +
                            Number(activeProcessRecord.outputTokens || 0)
                          ).toLocaleString("pt-BR")}{" "}
                          tokens ({activeProcessRecord.model})
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyAnalysis(activeProcessRecord.analysis)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copiar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadAnalysisTxt(activeProcessRecord)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Baixar .TXT</span>
                        </button>
                      </div>
                    </div>

                    {/* Conteúdo do Dossiê */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 max-h-[430px] overflow-y-auto">
                      <div className="whitespace-pre-wrap text-xs sm:text-sm text-slate-800 leading-relaxed font-sans">
                        {activeProcessRecord.analysis}
                      </div>
                    </div>

                    {/* Chat Econômico de Perguntas Direcionadas (Busca Local / RAG) */}
                    <div className="border-t border-slate-100 pt-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
                            <Search className="h-4 w-4 text-indigo-600" />
                            <span>
                              Perguntar Detalhes dos Autos (Busca Econômica por Página)
                            </span>
                          </h4>
                          <p className="text-[11px] text-slate-500">
                            {pdfDocData &&
                            pdfDocData.fileName === activeProcessRecord.fileName
                              ? "PDF carregado na memória: cada pergunta envia apenas as 8 páginas mais relevantes (~6k tokens)."
                              : "Responde usando o dossiê salvo (se quiser busca profunda nas 400 págs, basta reanexar o mesmo PDF acima)."}
                          </p>
                        </div>
                      </div>

                      {(activeProcessRecord.qaHistory || []).length > 0 && (
                        <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                          {activeProcessRecord.qaHistory.map((qa) => (
                            <div
                              key={qa.id}
                              className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 space-y-1.5 text-xs sm:text-sm"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px] text-indigo-800 font-semibold">
                                <span>Pergunta: {qa.question}</span>
                                <span className="shrink-0 text-slate-500 font-normal">
                                  {qa.pagesUsed?.length > 0
                                    ? `Págs. ${qa.pagesUsed.join(", ")} • `
                                    : ""}
                                  {Number(qa.tokensUsed || 0).toLocaleString("pt-BR")} tok
                                </span>
                              </div>
                              <p className="text-slate-800 whitespace-pre-wrap text-xs">
                                {qa.answer}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      <form
                        onSubmit={handleAskProcessQuestion}
                        className="flex flex-col sm:flex-row gap-2"
                      >
                        <input
                          type="text"
                          value={processQuestion}
                          onChange={(e) => setProcessQuestion(e.target.value)}
                          placeholder="Ex.: O que disse a testemunha sobre horas extras? Qual o índice de juros da sentença?"
                          className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs sm:text-sm focus:border-slate-900 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={askingProcess || !processQuestion.trim()}
                          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer shrink-0"
                        >
                          <Send className="h-4 w-4" />
                          <span>{askingProcess ? "Buscando..." : "Perguntar"}</span>
                        </button>
                      </form>
                    </div>
                  </>
                )}
              </section>
            </div>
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