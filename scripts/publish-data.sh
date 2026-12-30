#!/usr/bin/env bash
# Faz commit e push dos dados recolhidos pelos atualizadores (~/scripts/dash-update-dams.sh).
# A recolha pode demorar e a main avançar entretanto: se o push for recusado, o commit é
# reposto em cima da main nova. Em caso de conflito, recolhe os dados outra vez.
# Faz "reset --hard": só corre na cópia própria do atualizador (DASH_PUBLISH_DIR).
set -uo pipefail

OWN_DIR="${DASH_PUBLISH_DIR:-${HOME}/.local/share/dash-dams-repo}"
WAIT="${DASH_PUBLISH_WAIT_S:-10}"
PATHS=(data combustiveis luz euribor feriados sitemap.xml)

g() { git -c user.name="lcmadeira" -c user.email="lcmadeira@users.noreply.github.com" "$@"; }

fail() {
  echo "AVISO: publicação falhou · $1"
  exit 1
}

commit_data() {
  local p existing=()
  for p in "${PATHS[@]}"; do [ -e "$p" ] && existing+=("$p"); done
  [ ${#existing[@]} -gt 0 ] || return 1
  [ -n "$(git status --porcelain -- "${existing[@]}")" ] || return 1
  git add -- "${existing[@]}" || fail "git add"
  g commit --quiet -m "Atualizar dados do painel (data/)" || fail "git commit"
}

# 0: publicado (ou já publicado); 2: conflito; 1: push ou fetch falharam 3 vezes.
push_data() {
  local attempt
  for attempt in 1 2 3; do
    if git push --quiet origin HEAD:main; then
      echo "Publicado."
      return 0
    fi
    [ "$attempt" -lt 3 ] || return 1
    sleep "$WAIT"
    git fetch --quiet --depth 1 origin main || continue
    if ! g rebase --quiet --onto origin/main HEAD~1; then
      git rebase --abort
      return 2
    fi
    if [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ]; then
      echo "Já publicado."
      return 0
    fi
  done
  return 1
}

main() {
  local top status
  top="$(git rev-parse --show-toplevel 2>/dev/null)" || fail "não é um repositório Git"
  [ "$(realpath "$top")" = "$(realpath -m "$OWN_DIR")" ] || fail "só corre em $OWN_DIR (está em $top)"
  cd "$top" || fail "cd $top"

  commit_data || return 0
  push_data
  status=$?
  if [ "$status" -eq 2 ]; then
    echo "Conflito com a main: a recolher os dados outra vez."
    git reset --quiet --hard origin/main || fail "git reset"
    DASH_UPDATE_RETRY_MIN=0 node scripts/update-data.mjs || echo "AVISO: nenhuma fonte foi atualizada"
    commit_data || return 0
    push_data
    status=$?
  fi
  [ "$status" -eq 0 ] || fail "o push foi recusado; os dados ficam para a próxima execução"
}

main "$@"
