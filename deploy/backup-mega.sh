#!/usr/bin/env bash
# Backup diário do app no MEGA, cifrado com a chave pública: o servidor não consegue abrir; só quem tem a chave privada.
# Uso: backup-mega.sh <chave-publica.asc>
# Restaurar: gpg --decrypt ARQUIVO.tar.gz.gpg | tar -xz
set -euo pipefail
umask 077

CHAVE="${1:?informe a chave pública}"
GUARDAR=7
GUARDAR_FIRMWARES=2

avisar() {
  [ -n "${TELEGRAM_CHAT:-}" ] && [ -x /bin/telegram ] || return 0
  /bin/telegram -m "$TELEGRAM_CHAT" "⚠️ BACKUP APP TÉCNICO HOTNET" "Causa: o backup no MEGA falhou." "Verificar /var/log/hotnet-tecnico-backup.log." || true
}
trap avisar ERR
set -E

# A última cópia cifrada fica aqui e é sobrescrita na execução seguinte.
mkdir -p /var/lib/hotnet-tecnico-backup/gnupg
cd /var/lib/hotnet-tecnico-backup

no_mega() { mega-ls /HOTNET_TECNICO 2>/dev/null; }

# enviar <nome> <quantos guardar> <itens do app...>
enviar() {
  local nome="$1" guardar="$2" remoto velho
  shift 2
  remoto="$nome-$(date +%Y-%m-%d_%H%M).tar.gz.gpg"
  # Sessões abertas não entram: não servem para restaurar.
  tar -C /opt/hotnet-tecnico --exclude='sessoes.*' --exclude='*.parcial' --exclude='*.tmp' -cz "$@" \
    | gpg --batch --yes --quiet --homedir /var/lib/hotnet-tecnico-backup/gnupg --trust-model always \
        --recipient-file "$CHAVE" --encrypt -o "$nome.tar.gz.gpg"
  no_mega >/dev/null || mega-mkdir -p /HOTNET_TECNICO
  mega-put -q "$nome.tar.gz.gpg" "/HOTNET_TECNICO/$remoto"
  # Cópia antiga só sai depois de confirmar a nova.
  for _ in $(seq 60); do
    if no_mega | grep -xF "$remoto" >/dev/null; then break; fi
    sleep 5
  done
  no_mega | grep -xF "$remoto" >/dev/null
  echo "$(date '+%F %T') $remoto enviado ($(stat -c %s "$nome.tar.gz.gpg") bytes)"
  no_mega | { grep -E "^$nome-[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{4}\.tar\.gz\.gpg$" || true; } | sort -r | tail -n "+$((guardar + 1))" \
    | while IFS= read -r velho; do mega-rm -f "/HOTNET_TECNICO/$velho"; done
}

mega-whoami >/dev/null
enviar dados "$GUARDAR" config backend/logs backend/dados

# Firmwares mudam pouco e são grandes: vão só quando algo muda.
atual="$(cd /opt/hotnet-tecnico && find firmwares -type f -printf '%P %s %T@\n' | sort | sha256sum)"
if [ "$atual" != "$(cat firmwares.estado 2>/dev/null || true)" ]; then
  enviar firmwares "$GUARDAR_FIRMWARES" firmwares
  echo "$atual" > firmwares.estado
fi
