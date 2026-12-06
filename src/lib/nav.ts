import {
  BarChart3,
  Bot,
  CalendarDays,
  Clapperboard,
  Flag,
  Home,
  Megaphone,
  MessageSquare,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { rotuloDoMenu, type Termos } from "@/lib/termos";
import { pode, regraDaRota } from "@/lib/permissoes";

export type Role = "dono" | "profissional";

export type NavLeaf = {
  href: string;
  label: string;
  roles: Role[];
  /** outras telas que pertencem a este item (viram aba ou atalho): contam para o destaque do menu e para a permissão */
  tambem?: string[];
};

/** Telas que saíram do menu mas continuam acessíveis pela busca Ctrl+K (nenhuma tela foi apagada). */
export const ATALHOS_BUSCA: { href: string; label: string; group: string; roles: Role[] }[] = [
  { href: "/crm", label: "Funil de clientes", group: "Clientes", roles: ["dono", "profissional"] },
  { href: "/clientes/etiquetas", label: "Etiquetas", group: "Clientes", roles: ["dono"] },
  { href: "/clientes/listas", label: "Listas", group: "Clientes", roles: ["dono"] },
  { href: "/estoque", label: "Gestão de estoque", group: "Vender", roles: ["dono", "profissional"] },
  { href: "/midias", label: "Fotos e vídeos", group: "Meu robô", roles: ["dono"] },
  { href: "/robo/automacoes", label: "Automações do robô", group: "Divulgar", roles: ["dono"] },
  { href: "/campanhas/cadencias", label: "Sequências (cadências e envio)", group: "Divulgar", roles: ["dono"] },
  { href: "/dashboard/hoje", label: "ivva Hoje (agora dentro do Início)", group: "ivva Início", roles: ["dono", "profissional"] },
  { href: "/ajuda?abrir=boas-vindas", label: "Comece por aqui (vídeo)", group: "Ajuda", roles: ["dono", "profissional"] },
];

export type NavGroup = {
  id: string;
  label: string;
  icon: LucideIcon;
  /** vai pro rodapé do menu lateral */
  bottom?: boolean;
  /** ambiente à parte: aparece depois de um traço separador */
  separado?: boolean;
  /** item com a marca própria no menu (quadradinho em degradê e nome em serifa) */
  marca?: "boas" | "inicio" | "hoje" | "estudio";
  /** nome curto para a barra inferior do celular */
  curto?: string;
  items: NavLeaf[];
};

const AMBOS: Role[] = ["dono", "profissional"];
const DONO: Role[] = ["dono"];

// Estrutura de navegação. Só entram itens de telas que existem — novas
// telas (Campanhas, Canais, Relatórios...) entram aqui quando forem criadas.
export const NAV_GROUPS: NavGroup[] = [
  {
    id: "boas-vindas",
    label: "ivva Implantação",
    curto: "Implantação",
    icon: Flag,
    marca: "boas",
    items: [
      { href: "/dashboard/boas-vindas", label: "Implantação", roles: DONO },
    ],
  },
  {
    id: "inicio",
    label: "ivva Início",
    curto: "Início",
    icon: Home,
    marca: "inicio",
    items: [{ href: "/dashboard", label: "Início", roles: AMBOS, tambem: ["/dashboard/hoje"] }],
  },
  {
    id: "conversas",
    label: "Atender",
    curto: "Atender",
    icon: MessageSquare,
    separado: true,
    items: [
      { href: "/conversas", label: "Caixa de atendimento", roles: AMBOS },
      { href: "/pedidos", label: "Pedidos e orçamentos", roles: AMBOS },
      { href: "/sac", label: "SAC", roles: AMBOS },
      { href: "/conversas/monitor", label: "Monitor do robô", roles: AMBOS },
      { href: "/conversas/supervisor", label: "Supervisor", roles: DONO },
    ],
  },
  {
    id: "clientes",
    label: "Clientes",
    icon: Users,
    items: [
      { href: "/clientes", label: "Clientes", roles: DONO },
      { href: "/crm", label: "Funil de clientes", roles: AMBOS },
      { href: "/tarefas", label: "Oportunidades", roles: DONO },
    ],
  },
  {
    id: "agenda",
    label: "Agenda",
    icon: CalendarDays,
    items: [
      { href: "/calendario", label: "Calendário", roles: AMBOS },
      { href: "/calendario/tarefas", label: "Mural da equipe", roles: AMBOS },
    ],
  },
  {
    id: "financeiro",
    label: "Vender",
    icon: Wallet,
    items: [
      { href: "/catalogo", label: "Catálogo", roles: AMBOS, tambem: ["/estoque"] },
      { href: "/checkout", label: "Registrar venda", roles: AMBOS },
      { href: "/financeiro", label: "Financeiro", roles: DONO },
    ],
  },
  {
    id: "campanhas",
    label: "Divulgar",
    icon: Megaphone,
    items: [
      { href: "/campanhas", label: "Campanhas", roles: DONO },
      { href: "/campanhas/automacoes", label: "Automações", roles: DONO, tambem: ["/robo/automacoes", "/campanhas/cadencias"] },
      { href: "/campanhas/posts", label: "Calendário de posts", roles: DONO },
      { href: "/campanhas/site", label: "Site, chat e blog", roles: DONO },
      { href: "/campanhas/trafego", label: "Tráfego pago", roles: DONO },
    ],
  },
  {
    id: "robo",
    label: "Meu robô",
    icon: Bot,
    items: [
      { href: "/base-conhecimento", label: "Base de conhecimento", roles: DONO, tambem: ["/midias"] },
      { href: "/robo", label: "Jeito de atender", roles: DONO },
      { href: "/robo/regras", label: "Regras do robô", roles: DONO },
      { href: "/robo/vendas", label: "Vendas e pedidos", roles: DONO },
      { href: "/robo/simulador", label: "Testar o robô", roles: DONO },
    ],
  },
  {
    id: "relatorios",
    label: "Resultados",
    icon: BarChart3,
    items: [
      { href: "/relatorios", label: "Relatórios", roles: DONO },
      { href: "/relatorios/evolucao", label: "Evolução do negócio", roles: DONO },
    ],
  },
  {
    id: "estudio",
    label: "IVVA Estúdio",
    icon: Clapperboard,
    separado: true,
    marca: "estudio",
    items: [
      { href: "/estudio", label: "Vitrine e proposta", roles: DONO },
      { href: "/estudio/projeto", label: "Faça seu projeto", roles: DONO },
      { href: "/estudio/relatorios", label: "Meus relatórios", roles: DONO },
      { href: "/estudio/repositorio", label: "Repositório do projeto", roles: DONO },
    ],
  },
  {
    id: "config",
    label: "Ajustes",
    icon: Settings,
    bottom: true,
    items: [
      { href: "/canais", label: "WhatsApp e canais", roles: DONO },
      { href: "/integracoes", label: "Integrações e API", roles: DONO },
      { href: "/equipe", label: "Equipe", roles: DONO },
      { href: "/assinatura", label: "Minha assinatura", roles: DONO },
      { href: "/restaurar", label: "Restaurar", roles: DONO },
      { href: "/indique", label: "Indique e ganhe", roles: DONO },
      { href: "/ajuda", label: "Ajuda e vídeos", roles: AMBOS },
    ],
  },
];

/** Menu do administrador da plataforma (só aparece para quem tem is_platform_admin; as páginas também se protegem sozinhas). */
const GRUPO_ADMIN: NavGroup = {
  id: "admin-ivva",
  label: "Administração ivva",
  icon: ShieldCheck,
  bottom: true,
  items: [
    { href: "/admin/painel", label: "Gestão", roles: DONO },
    { href: "/admin/clientes", label: "Clientes (implantação)", roles: DONO },
    { href: "/admin/diagnosticos", label: "Diagnósticos", roles: DONO },
    { href: "/admin", label: "Visão geral", roles: DONO },
    { href: "/admin/estudio", label: "Pedidos do Estúdio", roles: DONO },
  ],
};

/** Grupos com só os itens que o perfil pode ver (grupos vazios somem). */
export function navGroupsForRole(role: Role, termos?: Termos, admin = false, permissoes?: unknown): NavGroup[] {
  const base = admin && role === "dono" ? [...NAV_GROUPS, GRUPO_ADMIN] : NAV_GROUPS;
  return base.map((g) => ({
    ...g,
    label: termos ? rotuloDoMenu(g.label, termos) : g.label,
    items: g.items.filter((i) => (role === "dono" ? i.roles.includes(role) : rotaPermitida(role, i.href, permissoes))).map((i) => ({ ...i, label: termos ? rotuloDoMenu(i.label, termos) : i.label })),
  })).filter((g) => g.items.length > 0);
}

/**
 * Trava de rotas no servidor (usada pelo middleware): o menu esconde o que o perfil não vê, mas
 * quem digita o endereço também precisa ser barrado. Vale o item de menu mais específico que
 * casa com o caminho (ex.: /conversas libera, /relatorios é só do dono). Caminho que
 * não casa com nenhum item e não é /dashboard fica restrito ao dono (inclui /admin).
 */
export function rotaPermitida(role: Role, pathname: string, permissoes?: unknown): boolean {
  if (role === "dono") return true;
  // Faturamento do negócio: só o administrador, mesmo para quem consulta relatórios.
  if (pathname.startsWith("/relatorios/evolucao")) return false;
  // Planejamento de divulgação: só o administrador, mesmo para quem consulta disparos.
  if (["/campanhas/cadencias", "/campanhas/posts", "/campanhas/site", "/campanhas/trafego"].some((r) => pathname.startsWith(r))) return false;
  const regra = regraDaRota(pathname);
  if (regra) return pode({ role, permissoes }, regra.area, regra.minimo);
  if (pathname === "/ajuda" || pathname === "/perguntas-frequentes" || pathname === "/politicas") return true; // ajuda, FAQ e contrato: todo perfil
  let melhor: NavLeaf | null = null;
  for (const grupo of NAV_GROUPS) {
    for (const item of grupo.items) {
      for (const h of [item.href, ...(item.tambem ?? [])]) {
        const casa = pathname === h || pathname.startsWith(h + "/");
        if (casa && (!melhor || h.length > melhor.href.length)) melhor = { ...item, href: h };
      }
    }
  }
  return melhor ? melhor.roles.includes(role) : false;
}
