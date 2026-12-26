# AI Recipe Assistant

Ask for a dish and get a recipe already sized for the people eating it, with calories calculated from the ingredients and a portion for each person.

**Next direction:** meal plans — see [docs/](docs/).

## Documentation
- [Architecture (as-is)](docs/ARCHITECTURE.md)
- [Product vision](docs/PRODUCT_VISION.md)
- [Roadmap](docs/ROADMAP.md)
- [Hosting](docs/HOSTING.md)
- [Personalization spec](docs/PERSONALIZATION_SPEC.md)

## 🚀 Key Features
- **Ask and portion:** Gemini writes a meal near the total the people need; the app counts it, scales it and shares it.
- **Private:** Names and body data are never sent to AI, and the app needs a login. Gemini gets the request, the number of people and one calorie total, and the words or photo of a meal you add to the diary, photos of food packages, plus the names of your products and snacks.
- **Our products and snacks:** Label values of foods you often buy are used in recipes and the diary and can be read from a photo of the package, and a snack fridge shows what still fits into the day.
- **Usual meals:** Prepare what you always eat the same way, such as a recipe with its sides, and add it to the diary with a few taps.
- **Food diary:** Write or photograph what you ate, check the foods and weights, and see the day's calories against your target.
- **Fits your day:** Portions follow what each person has already eaten today.
- **Weight:** Log your weight, see the trend, and get small suggested changes to your daily calories.
- **Shopping list:** Collect ingredients from your recipes or add things by hand; both phones see the same list.
- **Changes:** Ask for a change ("no onion") and the calories and portions are worked out again.
- **My recipes**: Save generated recipes, write your own, and edit any of them.
- **Adapting**: A saved recipe's amounts can be scaled to the people eating; the original is kept.
- **Portions**: Calories are calculated from the ingredients using USDA data, and the dish is shared between the people eating.

## 🛠 Tech Stack
- **Frontend:** Angular 21, TypeScript, CSS3
- **Backend:** Python 3.10+, FastAPI, Uvicorn
- **AI/LLM:** Google Gemini 2.5 Flash API
- **Database:** SQLite (for persistent storage of saved recipes)

## ⚙️ Setup & Installation

### 1. Clone the Repository
```
git clone https://github.com/MrRuke/ai-recepie
cd ai-recepie
```
### 2. Backend Setup (Python)
It is recommended to use a virtual environment:
```python
python -m venv .venv
# Activate on Windows:
.venv\Scripts\activate
# Activate on Mac/Linux:
source .venv/bin/activate

pip install -r requirements.txt
```
### 3. Frontend Setup (Angular)
```
cd frontend
npm install
cd ..
```
### 4. Configuration
Create a file at `.env` with your credentials:
```
GEMINI_API_KEY = "your_google_gemini_api_key"
```
### 5. Run the Application
Use the unified launcher to start both the backend and frontend simultaneously:
```python
python start_all.py
```

### 6. Create Your Login
Everyone who uses the app gets a login; the command asks for a password:
```
python scripts/manage_users.py add NAME
```

To run it on a server, follow [docs/HOSTING.md](docs/HOSTING.md).

### 7. Run the Tests
```
pip install -r requirements-dev.txt
python -m pytest
cd frontend
npm test -- --watch=false
```

## 🧠 Lessons Learned
- Designing a modular clean architecture in FastAPI (Routers, Services, Schemas).
- Handling asynchronous API calls and state management in Angular.
- Fine-tuning LLM prompts to output strictly formatted JSON data.