"""The threads that answer all requests.

Python computes one thing at a time. When twenty threads want to, each request costs three times the work, and each
thread keeps the memory that it had. Two are enough: when one waits for another server, the other one goes on."""

from concurrent.futures import ThreadPoolExecutor

workers = ThreadPoolExecutor(max_workers=2, thread_name_prefix="secretary-calendar")
