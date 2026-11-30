// O que cada pessoa da equipe (acesso "Usuário") pode fazer. O administrador escolhe em
// Conta e equipe. Administrador pode tudo. Os padrões aqui e na função pode() do banco
// precisam ser iguais.

export type Nivel = "nao" | "ver" | "editar";
export type Area = "equipe" | "estoque" | "produtos" | "robo" | "clientes" | "campanhas" | "importar" | "relatorios";

type Opcao = { valor: Nivel; rotulo: string };
const NAO_VER_MEXER: Opcao[] = [
  { valor: "nao", rotulo: "Ocultar" },
  { valor: "ver", rotulo: "Visualizar" },
  { valor: "editar", rotulo: "Configurar" },
];

export const AREAS: { id: Area; nome: string; explica: string; padrao: Nivel; opcoes: Opcao[] }[] = [
  {
    id: "equipe",
    nome: "Agenda e contatos da equipe",
    explica: "A própria agenda e os próprios contatos a pessoa sempre pode editar.",
    padrao: "ver",
    opcoes: [
      { valor: "nao", rotulo: "Somente a própria" },
      { valor: "ver", rotulo: "Consultar todos" },
      { valor: "editar", rotulo: "Editar todos" },
    ],
  },
  {
    id: "estoque",
    nome: "Quantidade em estoque",
    explica: "Entradas, saídas e ajustes de contagem. Vendas no Checkout baixam o estoque sempre.",
    padrao: "editar",
    opcoes: [
      { valor: "ver", rotulo: "Consultar" },
      { valor: "editar", rotulo: "Editar" },
    ],
  },
  {
    id: "produtos",
    nome: "Produtos, serviços e preços",
    explica: "Cadastrar e editar itens, preços, fotos e ficha técnica.",
    padrao: "ver",
    opcoes: NAO_VER_MEXER.slice(1),
  },
  {
    id: "robo",
    nome: "Robô e base de conhecimento",
    explica: "Ensinar o robô, jeito de atender, regras, automações, fotos e vídeos e o simulador.",
    padrao: "ver",
    opcoes: NAO_VER_MEXER,
  },
  {
    id: "clientes",
    nome: "Base de clientes e funil",
    explica: "Base completa, etiquetas, listas, oportunidades e colunas do funil.",
    padrao: "ver",
    opcoes: NAO_VER_MEXER,
  },
  {
    id: "campanhas",
    nome: "Disparos",
    explica: "Criar e enviar campanhas pelo WhatsApp.",
    padrao: "ver",
    opcoes: NAO_VER_MEXER,
  },
  {
    id: "importar",
    nome: "Importar dados",
    explica: "Planilhas de clientes, catálogo e histórico de vendas.",
    padrao: "nao",
    opcoes: [
      { valor: "nao", rotulo: "Ocultar" },
      { valor: "editar", rotulo: "Permitir importar" },
    ],
  },
  {
    id: "relatorios",
    nome: "Relatórios e faturamento",
    explica: "Números do negócio todo, comissões e exportação.",
    padrao: "nao",
    opcoes: [
      { valor: "nao", rotulo: "Ocultar" },
      { valor: "ver", rotulo: "Consultar" },
    ],
  },
];

const PESO: Record<Nivel, number> = { nao: 0, ver: 1, editar: 2 };

export type PerfilComPermissao = { role?: string | null; permissoes?: unknown } | null | undefined;

export function nivelDe(permissoes: unknown, area: Area): Nivel {
  const escolhido = (permissoes as Record<string, string> | null | undefined)?.[area];
  const def = AREAS.find((a) => a.id === area)!;
  return def.opcoes.some((o) => o.valor === escolhido) ? (escolhido as Nivel) : def.padrao;
}

export function pode(perfil: PerfilComPermissao, area: Area, minimo: Nivel = "editar"): boolean {
  if (!perfil) return false;
  if (perfil.role === "dono") return true;
  return PESO[nivelDe(perfil.permissoes, area)] >= PESO[minimo];
}

/** Telas que dependem de permissão (a mais específica vem primeiro). */
const ROTAS: [string, Area, Nivel][] = [
  ["/catalogo/importar", "importar", "editar"],
  ["/clientes/importar", "importar", "editar"],
  ["/relatorios/importar", "importar", "editar"],
  ["/campanhas/automacoes", "robo", "ver"],
  ["/campanhas/nova", "campanhas", "editar"],
  ["/campanhas", "campanhas", "ver"],
  ["/robo/simulador", "robo", "editar"],
  ["/robo", "robo", "ver"],
  ["/base-conhecimento", "robo", "ver"],
  ["/midias", "robo", "ver"],
  ["/clientes", "clientes", "ver"],
  ["/tarefas", "clientes", "ver"],
  ["/relatorios", "relatorios", "ver"],
];

export function regraDaRota(pathname: string): { area: Area; minimo: Nivel } | null {
  const r = ROTAS.find(([base]) => pathname === base || pathname.startsWith(base + "/"));
  return r ? { area: r[1], minimo: r[2] } : null;
}

export const MODELOS: { id: string; nome: string; explica: string; valores: Record<Area, Nivel> }[] = [
  {
    id: "atende",
    nome: "Somente atendimento",
    explica: "Responde clientes e cuida da própria agenda.",
    valores: { equipe: "nao", estoque: "ver", produtos: "ver", robo: "nao", clientes: "nao", campanhas: "nao", importar: "nao", relatorios: "nao" },
  },
  {
    id: "padrao",
    nome: "Consulta",
    explica: "Visualiza o negócio e edita o estoque, sem configurar a programação.",
    valores: Object.fromEntries(AREAS.map((a) => [a.id, a.padrao])) as Record<Area, Nivel>,
  },
  {
    id: "gerente",
    nome: "Gerente",
    explica: "Configura tudo, menos equipe, plano e WhatsApp.",
    valores: { equipe: "editar", estoque: "editar", produtos: "editar", robo: "editar", clientes: "editar", campanhas: "editar", importar: "editar", relatorios: "ver" },
  },
];
