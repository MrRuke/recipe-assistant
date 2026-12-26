import json
import os
import sys

from dotenv import load_dotenv
from google.genai import Client
from pypdf import PdfReader

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.config import CATALOG_PATH, DATA_DIR, LLM_MODEL  # noqa: E402

# 0-based page indexes of each book's table of contents
BOOKS_TOC = {
    "book1.pdf": [4, 5, 6],
}


def extract_toc_text(pdf_path, pages_to_read):
    print("Reading...")
    reader = PdfReader(pdf_path)
    text = ""
    for page_num in pages_to_read:
        if page_num < len(reader.pages):
            text += reader.pages[page_num].extract_text() + "\n"
    return text


def generate_catalog_json(text):
    print("Generating...")

    prompt = f"""
    Below is the Table of Contents text from a cookbook:
    {text}
    
    Task:
    Extract ONLY the recipe titles and their corresponding category headings (group names). 
    Strictly ignore page numbers, introductions, chapter numbers, author's notes, and any other metadata.
    
    Format:
    Return the result strictly as a valid JSON array of objects. Each object should represent a category.
    Example format:
    [
      {{
        "groupName": "Breakfast",
        "values": ["Syriki (Cheese Pancakes)", "Vegetable Omelet"]
      }},
      {{
        "groupName": "Main Dishes",
        "values": ["Baked Salmon", "Chicken Stir-fry"]
      }}
    ]
    
    Constraint:
    Do not include any conversational text, explanations, or markdown formatting blocks. Return only the raw JSON.
    """

    load_dotenv()
    client = Client(api_key=os.getenv("GEMINI_API_KEY"))
    response = client.models.generate_content(model=LLM_MODEL, contents=prompt)

    clean_text = response.text.replace("```json", "").replace("```", "").strip()  # type: ignore
    return json.loads(clean_text)


def main():
    all_entries = []
    for pdf_file, toc_pages in BOOKS_TOC.items():
        print(f"\n🔍 Extracting recipes from the table of contents: {pdf_file}")
        try:
            toc_text = extract_toc_text(os.path.join(DATA_DIR, pdf_file), toc_pages)
            catalog_list = generate_catalog_json(toc_text)
            all_entries.extend(catalog_list)
            print(f"Added {len(catalog_list)} groups from this book.")
        except Exception as e:
            sys.exit(
                f"❌ Error while processing {pdf_file}: {e}\nThe existing catalog was not changed."
            )

    grouped_catalog = {}

    for entry in all_entries:
        group_name = entry.get("groupName", "Разное")
        recipe_values = entry.get("values", [])

        if group_name not in grouped_catalog:
            grouped_catalog[group_name] = set()

        for recipe in recipe_values:
            grouped_catalog[group_name].add(recipe)

    master_catalog = []
    for name in sorted(grouped_catalog.keys()):
        master_catalog.append(
            {"groupName": name, "values": sorted(list(grouped_catalog[name]))}
        )

    with open(CATALOG_PATH, "w", encoding="utf-8") as f:
        json.dump(master_catalog, f, ensure_ascii=False, indent=4)

    print(
        f"\n✅ Done! A total of {len(master_catalog)} unique groups have been collected from all books. Saved in {CATALOG_PATH}"
    )


if __name__ == "__main__":
    main()
