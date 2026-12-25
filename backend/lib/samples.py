"""Sample projects for demos. Both are real public repositories with a real live app,
so the agents produce genuine output (no fake results)."""

SAMPLES = [
    {
        "key": "saucedemo",
        "name": "Sauce Demo Shop",
        "description": "E-commerce demo: login, product list, cart and checkout.",
        "repo_url": "https://github.com/saucelabs/sample-app-web",
        "branch": "",
        "app_url": "https://www.saucedemo.com",
        "requirements_text": """1. Login
- A user can log in with username "standard_user" and password "secret_sauce" and lands on the Products page.
- Username and password are required; a clear error is shown when either is missing.
- The user "locked_out_user" must see the error "Sorry, this user has been locked out."
- Wrong credentials show an error and the user stays on the login page.

2. Products
- Logged-in users see a list of products with name, description and price.
- Products can be sorted by Name (A to Z, Z to A) and Price (low to high, high to low).

3. Cart
- "Add to cart" adds a product; the cart badge shows the number of items.
- "Remove" removes a product and updates the badge.
- The cart page lists added products and allows continuing shopping.

4. Checkout
- Checkout requires First Name, Last Name and Postal Code; missing fields show an error.
- The overview page shows item total, tax and total.
- Finishing the order shows "Thank you for your order!".

5. Logout
- The user can log out from the menu and returns to the login page.
""",
    },
    {
        "key": "todomvc",
        "name": "TodoMVC (React)",
        "description": "Task list app: add, edit, complete, filter and clear todos.",
        "repo_url": "https://github.com/tastejs/todomvc",
        "branch": "",
        "app_url": "https://demo.playwright.dev/todomvc/",
        "requirements_text": """1. Add todos
- Typing in "What needs to be done?" and pressing Enter adds a todo to the list.
- Empty or whitespace-only text must not create a todo.
- Text is trimmed before saving.

2. Complete todos
- Each todo has a checkbox to mark it complete; "Mark all as complete" toggles all.
- The counter shows the number of items left ("1 item left" / "2 items left").

3. Edit and delete
- Double-clicking a todo allows editing; Enter saves, Escape cancels.
- Clearing the text while editing deletes the todo.
- The destroy (x) button removes a todo.

4. Filters
- "All", "Active" and "Completed" filters show the matching todos.
- "Clear completed" removes all completed todos.

5. Persistence
- Todos remain after reloading the page.
""",
    },
]
