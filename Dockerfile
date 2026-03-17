FROM python:3.12-slim

RUN apt-get update && apt-get install -y nodejs npm && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Python deps
COPY server/requirements.txt ./server/requirements.txt
RUN pip install --no-cache-dir -r server/requirements.txt

# Build frontend
COPY client/ ./client/
RUN cd client && npm install && npm run build

# Copy remaining source
COPY server/ ./server/
COPY standard_timelines/ ./standard_timelines/
RUN mkdir -p data

ENV FLASK_APP=server/app.py
ENV SECRET_KEY=change-me-in-production
EXPOSE 8080

CMD ["flask", "run", "--host=0.0.0.0", "--port=8080"]
