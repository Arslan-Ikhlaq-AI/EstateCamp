#!/usr/bin/env bash
#
# Puts the newest pushed code on the AWS server. Run it there, not on the laptop:
#
#   live:     cd /var/www/estatecamp/production/EstateCamp && git fetch -q origin main && bash <(git show FETCH_HEAD:deploy.sh) production
#   staging:  cd /var/www/estatecamp/staging/EstateCamp && git fetch -q origin stagging && bash <(git show FETCH_HEAD:deploy.sh) staging
#
# The pages are built in a folder of their own while the site keeps working, so
# a failed build changes nothing. The database is then saved to ~/backups/deploy,
# and the site is closed for the short time the new code takes its place. When
# that fails, the code and pages from before are put back.

set -Eeuo pipefail

BASE="${BASE:-/var/www/estatecamp}"
KEEP_BACKUPS=10

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
stop() { printf '\n\033[31m%s\033[0m\n' "$*" >&2; exit 1; }

# As the web server's user, so the files it writes stay its own.
artisan() { sudo -u www-data env HOME=/tmp php artisan "$@" --no-ansi; }

use_code() {
    # Without its scripts, which would run artisan as the wrong user.
    composer install --no-dev --no-scripts --no-interaction --no-progress --quiet
    artisan package:discover > /dev/null
    artisan optimize > /dev/null
}

restart_programs() {
    sudo systemctl reload php8.5-fpm
    sudo supervisorctl restart "$programs-queue" "$programs-reverb"
}

give_up() {
    trap - ERR INT TERM
    rm -rf public/build-new
    [ -z "${backup:-}" ] || rm -f "$backup"
    stop "It stopped before anything was changed. $site still runs the version from before. The reason is in the lines above."
}

put_back() {
    trap - ERR INT TERM
    set +e
    say "Something went wrong. Putting the version from before back"
    git reset --quiet --hard "$before"
    if [ -d public/build-old ]; then
        rm -rf public/build
        mv public/build-old public/build
    fi
    use_code
    restart_programs
    artisan up
    stop "The new version was NOT put on $site. The database as it was before is in $backup"
}

main() {
    site="${1:-}"
    case "$site" in
        production) branch=main programs=estatecamp-production database=estatecamp_production address=https://app.estatecamp.com ;;
        staging) branch=stagging programs=estatecamp database=estatecamp_staging address=https://staging.estatecamp.com ;;
        *) stop "Write production or staging after the command" ;;
    esac

    cd "$BASE/$site/EstateCamp"

    exec 9> "$HOME/.estatecamp-deploy.lock"
    flock -n 9 || stop "Another deploy is still running. Wait for it to finish."

    git fetch --quiet origin "$branch"
    before="$(git rev-parse HEAD)"
    new="$(git rev-parse FETCH_HEAD)"

    git -c core.fileMode=false diff --quiet HEAD || stop "Files were changed on the server itself, so nothing was done. See them with: git status"
    git merge-base --is-ancestor "$before" "$new" || stop "The server has code that is not on GitHub, so nothing was done."

    say "1/4 Building the pages of $(git log -1 --format='%h (%s)' "$new"). The site keeps working"
    trap give_up ERR INT TERM
    work="$HOME/estatecamp-build"
    mkdir -p "$work"
    find "$work" -mindepth 1 -maxdepth 1 ! -name node_modules ! -name .packages -exec rm -rf {} +
    git archive "$new" | tar -x -C "$work"
    sudo grep -E '^(APP_NAME|VITE_APP_NAME)=' .env > "$work/.env" || true
    (
        trap - ERR INT TERM
        cd "$work"
        # Packages are fetched again only when they changed.
        if [ ! -d node_modules ] || ! sha256sum --check --status .packages 2> /dev/null; then
            rm -f .packages
            nice npm ci --no-audit --no-fund --loglevel=error
            sha256sum package-lock.json > .packages
        fi
        nice npx vite build --logLevel warn
    )
    [ -s "$work/public/build/manifest.json" ]
    rm -rf public/build-new public/build-old
    cp -r "$work/public/build" public/build-new

    say "2/4 Saving the database"
    mkdir -p "$HOME/backups/deploy"
    chmod 700 "$HOME/backups" "$HOME/backups/deploy"
    backup="$HOME/backups/deploy/$site-$(date +%F-%H%M%S).dump"
    sudo -u postgres pg_dump -Fc "$database" > "$backup"
    pg_restore -l "$backup" | grep 'TABLE DATA' > /dev/null
    chmod 600 "$backup"
    ls -1t "$HOME/backups/deploy/$site"-*.dump | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm --

    say "3/4 Putting the new version in place"
    trap put_back ERR INT TERM
    artisan down --retry=15 > /dev/null
    git merge --quiet --ff-only "$new"
    if [ -d public/build ]; then
        mv public/build public/build-old
    fi
    mv public/build-new public/build
    use_code
    artisan migrate --force
    artisan help:sync
    restart_programs
    artisan up > /dev/null
    trap - ERR INT TERM
    rm -rf public/build-old

    say "4/4 Checking $address"
    status="$(curl -s -o /dev/null -m 60 -w '%{http_code}' "$address/login" || true)"
    sudo supervisorctl status "$programs-queue" "$programs-reverb" || true
    [ "$status" = 200 ] || stop "The new version is in place, but the sign-in page answered $status. Check storage/logs/laravel.log"
    say "Done. $site is on the newest version: $(git log -1 --format='%h %s')"
}

main "$@"
exit
