import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { rotaPermitida } from "@/lib/nav";

// Mantém a sessão do Supabase sempre atualizada a cada request (necessário
// pro App Router — sem isso o usuário é deslogado sozinho depois de um tempo).
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // getClaims confere a assinatura do login aqui mesmo (chaves assimétricas do Supabase), sem ir ao
  // servidor de autenticação a cada clique; renova a sessão quando o token vence, como o getUser fazia.
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims?.sub ? { id: claimsData.claims.sub as string } : null;

  const { pathname } = request.nextUrl;

  // Admin vendo a conta de um cliente ("Suporte ivva", somente leitura): o app não aceita nada que grave
  // (server actions e /api usam POST). O banco e o Storage também recusam; isto barra chamadas externas.
  if (user && !["GET", "HEAD", "OPTIONS"].includes(request.method)) {
    const { data: leitura } = await supabase.from("users").select("somente_leitura").eq("id", user.id).maybeSingle();
    if (leitura?.somente_leitura) {
      return NextResponse.json({ erro: "Modo ver como cliente: somente leitura." }, { status: 403 });
    }
  }

  // Rotas de API (webhooks da Meta/Stripe) e o callback de auth (troca o
  // código do link de e-mail por sessão) nunca têm sessão de usuário
  // normal — não são visitas de navegador logado.
  if (pathname.startsWith("/api/") || pathname.startsWith("/auth/")) {
    return response;
  }

  // "/" é a landing page pública. /planos e /bem-vindo fazem parte do fluxo
  // público de assinatura — negócio novo escolhe plano e paga antes de ter
  // conta. /esqueci-senha e /redefinir-senha precisam ser acessíveis sem
  // sessão (é justamente pra quem não consegue entrar).
  const isPublicRoute =
    pathname === "/" ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/planos") ||
    pathname.startsWith("/fundadores") ||
    pathname.startsWith("/bem-vindo") ||
    pathname.startsWith("/convite") ||
    pathname.startsWith("/r/") ||
    pathname.startsWith("/esqueci-senha") ||
    pathname.startsWith("/redefinir-senha") ||
    pathname.startsWith("/contrato") ||
    pathname.startsWith("/estudio-ivva");

  if (!user && !isPublicRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (user && (pathname.startsWith("/login") || pathname === "/")) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  // Perfil do usuário nas telas internas: papel (dono ou profissional) e se o acesso do negócio
  // está bloqueado por falta de pagamento. Uma consulta só para as duas checagens.
  if (user && !isPublicRoute) {
    const { data: perfil } = await supabase
      .from("users")
      .select("role, permissoes, tenants(acesso_bloqueado)")
      .eq("id", user.id)
      .maybeSingle();

    // Assinatura em atraso/cancelada (avisado pelo webhook da Stripe) trava o resto do sistema,
    // mas nunca Minha assinatura — é lá que o dono corrige o pagamento. Vem antes da checagem de
    // perfil para o usuário comum de um negócio bloqueado não ficar em um vai e volta sem fim.
    const naAssinatura = pathname.startsWith("/assinatura") || pathname === "/conta";
    if ((perfil?.tenants as unknown as { acesso_bloqueado: boolean } | null)?.acesso_bloqueado) {
      if (naAssinatura) return response;
      const url = request.nextUrl.clone();
      url.pathname = "/assinatura";
      url.search = "?bloqueado=1";
      return NextResponse.redirect(url);
    }

    // Profissional é usuário comum: só entra nas telas liberadas a ele (ver rotaPermitida em
    // nav.ts). O menu já esconde o resto, e aqui quem digita o endereço também é barrado.
    // Cobre as telas e as ações delas, que chegam pelo mesmo endereço.
    const papel = perfil?.role === "profissional" ? "profissional" : "dono";
    if (!rotaPermitida(papel, pathname, perfil?.permissoes)) {
      const url = request.nextUrl.clone();
      url.pathname = "/dashboard";
      url.search = "";
      return NextResponse.redirect(url);
    }
  }

  return response;
}
