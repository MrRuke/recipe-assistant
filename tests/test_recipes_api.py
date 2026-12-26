from app import database

RECIPE = {"title": "Лососевый суп", "macros": {"calories": 341}}


def test_uses_a_temporary_database():
    path = database.sqlite_conn.execute("PRAGMA database_list").fetchone()[2]
    assert "ai-recepie" not in path


def test_saved_recipe_can_be_listed_and_deleted(api):
    saved = api.post(
        "/api/recipes/save", json={"original_query": "суп", "recipe_data": RECIPE}
    )
    assert saved.status_code == 200

    [favorite] = api.get("/api/recipes/favorites").json()["favorites"]
    assert favorite["original_query"] == "суп"
    assert favorite["recipe_data"] == RECIPE

    assert api.delete(f"/api/recipes/favorites/{favorite['id']}").status_code == 200
    assert api.get("/api/recipes/favorites").json() == {"favorites": []}
