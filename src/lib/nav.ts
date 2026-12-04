import {
  BarChart3,
  Bot,
  CalendarDays,
  Clapperboard,
  Flag,
  PlayCircle,
  Home,
  Megaphone,
  MessageSquare,
  Package,
  Plug,
  Settings,
  Sun,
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
};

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
    label: "ivva Boas-vindas",
    icon: Flag,
    marca: "boas",
    items: [
      { href: "/dashboard/boas-vindas", label: "Boas-vindas", roles: DONO },
      { href: "/dashboard/primeiros-passos", label: "Primeiros passos", roles: DONO },
    ],
  },
  {
    id: "inicio",
    label: "ivva Início",
    curto: "Início",
    icon: Home,
    marca: "inicio",
    items: [{ href: "/dashboard", label: "Início", roles: AMBOS }],
  },
  {
    id: "hoje",
    label: "ivva Hoje",
    icon: Sun,
    marca: "hoje",
    items: [{ href: "/dashboard/hoje", label: "ivva Hoje · Painel", roles: AMBOS }],
  },
  {
    id: "conversas",
    label: "Conversas",
    icon: MessageSquare,
    separado: true,
    items: [
      { href: "/conversas", label: "Caixa de atendimento", roles: AMBOS },
      { href: "/conversas/monitor", label: "Monitor do robô", roles: AMBOS },
      { href: "/pedidos", label: "Pedidos e orçamentos", roles: AMBOS },
      { href: "/sac", label: "SAC", roles: AMBOS },
      { href: "/conversas/supervisor", label: "Supervisor", roles: DONO },
    ],
  },
  {
    id: "clientes",
    label: "Clientes",
    icon: Users,
    items: [
      { href: "/clientes", label: "Base de clientes", roles: DONO },
      { href: "/crm", label: "CRM + Funil de Vendas", roles: AMBOS },
      { href: "/clientes/etiquetas", label: "Etiquetas", roles: DONO },
      { href: "/clientes/listas", label: "Listas", roles: DONO },
    ],
  },
  {
    id: "campanhas",
    label: "Campanhas",
    icon: Megaphone,
    items: [
      { href: "/campanhas", label: "Disparos", roles: DONO },
      { href: "/campanhas/automacoes", label: "Automações", roles: DONO },
      { href: "/campanhas/cadencias", label: "Cadências e envio", roles: DONO },
      { href: "/campanhas/posts", label: "Calendário de posts", roles: DONO },
      { href: "/campanhas/site", label: "Site, chat e blog", roles: DONO },
      { href: "/campanhas/trafego", label: "Tráfego pago", roles: DONO },
    ],
  },
  {
    id: "agenda",
    label: "Agenda",
    icon: CalendarDays,
    items: [
      { href: "/calendario", label: "Calendário", roles: AMBOS },
      { href: "/tarefas", label: "Oportunidades", roles: DONO },
      { href: "/calendario/tarefas", label: "Avisos e tarefas", roles: AMBOS },
    ],
  },
  {
    id: "financeiro",
    label: "Financeiro",
    icon: Wallet,
    items: [
      { href: "/checkout", label: "Checkout", roles: AMBOS },
      { href: "/financeiro", label: "Fluxo de caixa e contas", roles: DONO },
    ],
  },
  {
    id: "estoque",
    label: "Catálogo e estoque",
    icon: Package,
    items: [
      { href: "/catalogo", label: "Catálogo Prod e Serv", roles: AMBOS },
      { href: "/estoque", label: "Gestão de estoque", roles: AMBOS },
    ],
  },
  {
    id: "robo",
    label: "Meu robô",
    icon: Bot,
    items: [
      { href: "/base-conhecimento", label: "Base de conhecimento", roles: DONO },
      { href: "/midias", label: "Fotos e vídeos", roles: DONO },
      { href: "/robo", label: "Jeito de atender", roles: DONO },
      { href: "/robo/vendas", label: "Vendas e pedidos", roles: DONO },
      { href: "/robo/automacoes", label: "Automações do robô", roles: DONO },
      { href: "/robo/simulador", label: "Testar o robô", roles: DONO },
    ],
  },
  {
    id: "relatorios",
    label: "Relatórios",
    icon: BarChart3,
    items: [
      { href: "/relatorios", label: "Relatórios e exportação", roles: DONO },
      { href: "/relatorios/evolucao", label: "Evolução do negócio", roles: DONO },
    ],
  },
  {
    id: "canais",
    label: "Canais",
    icon: Plug,
    items: [
      { href: "/canais", label: "WhatsApp e canais", roles: DONO },
      { href: "/integracoes", label: "Integrações e API", roles: DONO },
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
    label: "Configurações",
    icon: Settings,
    bottom: true,
    items: [{ href: "/equipe", label: "Equipe", roles: DONO },
      { href: "/assinatura", label: "Minha assinatura", roles: DONO },
      { href: "/indique", label: "Indique e ganhe", roles: DONO }],
  },
  {
    id: "videos",
    label: "Vídeos de ajuda",
    icon: PlayCircle,
    bottom: true,
    items: [
      { href: "/ajuda?abrir=boas-vindas", label: "Comece por aqui", roles: AMBOS },
      { href: "/ajuda", label: "Todos os vídeos e guias", roles: AMBOS },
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
      const casa = pathname === item.href || pathname.startsWith(item.href + "/");
      if (casa && (!melhor || item.href.length > melhor.href.length)) melhor = item;
    }
  }
  return melhor ? melhor.roles.includes(role) : false;
}
