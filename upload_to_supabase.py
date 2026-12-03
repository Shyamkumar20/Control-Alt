import json
import os
import time

from dotenv import load_dotenv
from supabase import create_client

load_dotenv()


def create_supabase_client():
    url = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_SECRET_KEY")

    if not url or not key:
        raise RuntimeError("Supabase server credentials are not configured.")

    return create_client(url, key)


def upload_records(records, *, dry_run=False):
    if not isinstance(records, list):
        raise ValueError("Records must be a JSON list")

    if dry_run:
        print(f"Dry run: skipped upload of {len(records)} records")
        return len(records)

    supabase = create_supabase_client()
    batch_size = 100
    processed = 0

    for start in range(0, len(records), batch_size):
        batch = records[start : start + batch_size]

        for attempt in range(3):
            try:
                result = (
                    supabase.table("software")
                    .upsert(batch, on_conflict="github_repo_id")
                    .execute()
                )

                if getattr(result, "error", None):
                    raise RuntimeError("Supabase rejected the upload")

                processed += len(batch)
                print(f"Processed {processed}/{len(records)} records")
                break

            except Exception:
                if attempt == 2:
                    raise RuntimeError("Supabase upload failed") from None

                wait_seconds = 2 ** (attempt + 1)
                print(f"Upload failed; retrying in {wait_seconds} seconds")
                time.sleep(wait_seconds)

    return processed


def main():
    with open("software.json", "r", encoding="utf-8") as file:
        records = json.load(file)

    processed = upload_records(records)
    print(f"Upload finished. Processed {processed} records.")


if __name__ == "__main__":
    main()
