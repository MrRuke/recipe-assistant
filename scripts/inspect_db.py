import os
import sys

import chromadb

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.config import CHROMA_DB_PATH  # noqa: E402


def main():
    chroma_client = chromadb.PersistentClient(path=CHROMA_DB_PATH)
    collection = chroma_client.get_collection(name="pp_recipes_knowledge")

    documents = collection.get(include=["documents"])["documents"] or []
    total_chunks = len(documents)

    print(f"Total chunks in db: {total_chunks}\n")

    if total_chunks > 0:
        print("=== First 3 fragments ===")
        for i in range(min(3, total_chunks)):
            print(f"\n--- Chunk {i + 1} ---")
            print(documents[i][:300] + "...")

        print("\n\n=== Last 3 fragments ===")
        for i in range(max(0, total_chunks - 3), total_chunks):
            print(f"\n--- Chunk {i + 1} ---")
            print(documents[i][:300] + "...")
    else:
        print("No data!")


if __name__ == "__main__":
    main()
