FROM cachyos/cachyos:latest

RUN pacman -Syu --noconfirm
RUN pacman -S --noconfirm archlinux-keyring

RUN pacman -S --noconfirm \
    ffmpeg \
    deno \
    fontconfig \
    ttf-dejavu \
    ttf-liberation \
    noto-fonts \
    && fc-cache -fv \
    && mkdir -p /usr/share/fonts

WORKDIR /app/chargen

CMD ["deno", "run", "prod-server"]
