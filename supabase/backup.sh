#!/usr/bin/env bash
# Makes a backup of the live database on this computer. It only reads.
#
#     bash supabase/backup.sh
#
# It asks for the address (Supabase, Connect, Session pooler) and for the database password.
# The password is not shown, not saved and not part of any command line.
#
# The file holds email addresses and logins of real people. Keep it private, never in this
# repository. Pictures in Supabase Storage are not in it, only the list of them.
set -euo pipefail
umask 077

image=docker.io/library/postgres:17-alpine
folder=${BACKUP_FOLDER:-$HOME/miniblogs-backup}
engine=$(command -v podman || command -v docker) || { echo "This needs podman or docker."; exit 1; }

echo "In Supabase press Connect, choose Session pooler, and copy the address."
echo "It may still say [YOUR-PASSWORD]. Leave that as it is."
read -rp "Address: " address
pattern='^postgres(ql)?://([^:/@]+)(:.*)?@([A-Za-z0-9.-]+):([0-9]+)/([A-Za-z0-9_-]+)([?].*)?$'
if [[ ! $address =~ $pattern ]]; then
  echo "This is not a database address. It starts with postgresql:// and ends with /postgres."
  exit 1
fi
export PGUSER=${BASH_REMATCH[2]} PGHOST=${BASH_REMATCH[4]} PGPORT=${BASH_REMATCH[5]} PGDATABASE=${BASH_REMATCH[6]}
unset address
if [[ $PGPORT == 6543 ]]; then
  echo "This is the Transaction pooler (6543). Choose Session pooler, its number is 5432."
  exit 1
fi
read -rsp "Database password (you will not see it): " PGPASSWORD
echo
export PGPASSWORD PGSSLMODE=${PGSSLMODE:-require} PGCONNECT_TIMEOUT=15

# Names only: podman takes the values from here, so they are in no list of running programs.
in_postgres() {
  "$engine" run --rm -i --network=host \
    -e PGUSER -e PGHOST -e PGPORT -e PGDATABASE -e PGPASSWORD -e PGSSLMODE -e PGCONNECT_TIMEOUT "$image" "$@"
}

mkdir -p "$folder"
chmod 700 "$folder"
file=$folder/$(date +%Y-%m-%d-%H%M).dump
if [[ -e $file ]]; then echo "$file is there already. Try again in a minute."; exit 1; fi
trap 'rm -f "$file.part"' EXIT

echo "Making the backup. This can take a few minutes."
# The tables that Supabase keeps for itself are left out: this login may not read all of them.
in_postgres pg_dump --format=custom --no-owner \
  --schema=public --schema=auth --schema=storage --schema=blog --schema=blog_private \
  --exclude-table='auth.schema_migrations' --exclude-table='storage.migrations' \
  --exclude-table='storage.*vector*' --exclude-table='storage.*analytics*' --exclude-table='storage.*iceberg*' \
  > "$file.part"

# A file that cannot be read back is no backup.
echo "Reading it back."
"$engine" run --rm -i "$image" pg_restore --data-only --schema=public --file=- < "$file.part" > /dev/null
list=$("$engine" run --rm -i "$image" pg_restore --list < "$file.part")
for table in "public posts" "auth users"; do
  if ! grep -q "TABLE DATA $table " <<< "$list"; then
    echo "The backup has no table \"$table\". Something is wrong, so it was not kept."
    exit 1
  fi
done
mv "$file.part" "$file"

echo
echo "Done: $file ($(du -h "$file" | cut -f1))"
echo "Rows in the live database now:"
in_postgres psql -XAt -F ': ' -c "select 'posts', count(*) from public.posts union all select 'accounts', count(*) from auth.users"
echo "Copy the file to a second place too, such as a USB stick."
