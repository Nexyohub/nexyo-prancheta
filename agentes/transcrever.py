#!/usr/bin/env python3
"""Transcreve UM áudio do painel da Aurora com o whisper local (faster-whisper, modelo já em cache, sem rede).

Uso: python3 transcrever.py <arquivo>  →  imprime o texto em stdout (vazio se não houver fala).
O daemon (daemon.mjs) chama isto sem shell, com teto de tempo. Nada sai do Mac: local_files_only impede baixar modelo.
Env: HUB_WHISPER_MODELO (padrão "small"; "base" é mais rápido, "large-v3" mais preciso e bem mais lento).
"""
import os
import sys


def main() -> int:
    if len(sys.argv) != 2 or not os.path.isfile(sys.argv[1]):
        print("uso: transcrever.py <arquivo>", file=sys.stderr)
        return 2
    from faster_whisper import WhisperModel

    modelo = WhisperModel(os.environ.get("HUB_WHISPER_MODELO", "small"), device="cpu", compute_type="int8", local_files_only=True)
    partes, _ = modelo.transcribe(sys.argv[1], language="pt", vad_filter=True, beam_size=5)
    print(" ".join(p.text.strip() for p in partes).strip())
    return 0


if __name__ == "__main__":
    sys.exit(main())
