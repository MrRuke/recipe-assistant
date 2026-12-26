import os
import sys

import chromadb
from dotenv import load_dotenv
from google.genai import Client
from pypdf import PdfReader

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.config import CHROMA_DB_PATH, DATA_DIR, EMBEDDING_MODEL  # noqa: E402

BOOKS = ["book1.pdf"]


def extract_text_from_pdf(pdf_path):
    """Reads PDF and merges text from all pages."""
    reader = PdfReader(pdf_path)
    text = ""
    for page in reader.pages:
        extracted = page.extract_text()
        if extracted:
            text += extracted + "\n"
    return text


def split_into_chunks(full_text):
    chunks = []
    current_chunk = ""

    for para in full_text.split("\n\n"):
        if len(current_chunk) > 800:
            chunks.append(current_chunk.strip())
            current_chunk = para
        else:
            current_chunk += "\n\n" + para

    if current_chunk:
        chunks.append(current_chunk.strip())

    return [c for c in chunks if len(c) > 50]


def embed_and_store_pdf(filename, collection, client):
    """Replaces all stored chunks of one book. On any error the old chunks stay."""
    file_path = os.path.join(DATA_DIR, filename)
    print(f"\nI'm starting to process the book: {file_path}")

    if not os.path.exists(file_path):
        sys.exit(f"❌ ERROR: File {filename} not found in data/!")

    chunks = split_into_chunks(extract_text_from_pdf(file_path))
    if not chunks:
        sys.exit(f"❌ ERROR: No text found in {filename}. Is it a scanned PDF?")
    print(f"Split into {len(chunks)} fragments. Vectorizing...")

    # Embed everything before touching the collection, so a failure loses nothing.
    vectors = [
        client.models.embed_content(model=EMBEDDING_MODEL, contents=chunk)
        .embeddings[0]
        .values
        for chunk in chunks
    ]

    safe_filename = filename.replace(".pdf", "").replace(" ", "_")
    collection.delete(where={"source": filename})
    collection.add(
        embeddings=vectors,
        documents=chunks,
        metadatas=[{"source": filename}] * len(chunks),
        ids=[f"{safe_filename}_chunk_{i}" for i in range(len(chunks))],
    )

    print(f"✅ Book '{filename}' successfully uploaded to the database!")


def main():
    load_dotenv()
    client = Client(api_key=os.getenv("GEMINI_API_KEY"))
    chroma_client = chromadb.PersistentClient(path=CHROMA_DB_PATH)
    collection = chroma_client.get_or_create_collection(name="pp_recipes_knowledge")

    for book in BOOKS:
        embed_and_store_pdf(book, collection, client)


if __name__ == "__main__":
    main()
