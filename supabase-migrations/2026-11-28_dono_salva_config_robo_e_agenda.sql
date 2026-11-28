-- Correção: o dono não conseguia salvar a personalidade/regras do robô nem o horário da agenda
-- ("permission denied for table tenants"). Colunas novas entraram sem permissão de UPDATE.
-- A regra de acesso tenant_update_owner continua valendo: só o dono, só o próprio negócio.
-- Plano, bloqueio e limites seguem sem permissão.
-- Reverter: revoke update (antecedencia_minima_horas, segmento, horarios_semana, horario_abertura, horario_fechamento, dias_funcionamento) on public.tenants from authenticated;
grant update (antecedencia_minima_horas, segmento, horarios_semana, horario_abertura, horario_fechamento, dias_funcionamento)
  on public.tenants to authenticated;
