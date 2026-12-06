import { redirect } from "next/navigation";

// O painel "ivva Hoje" agora faz parte do Início. Este endereço continua valendo para links antigos.
export default function IvvaHojePage() {
  redirect("/dashboard");
}
