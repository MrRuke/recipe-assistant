FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Inside a container the app must listen on all interfaces to be reachable.
ENV APP_HOST=0.0.0.0

CMD ["python", "launcher.py"]